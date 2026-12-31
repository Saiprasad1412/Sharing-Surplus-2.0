import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import type { Request, Response } from "express";
import { z } from "zod";
import { db, publicDemo } from "./db";
import { cookieName, hashPassword, issueSession, limit, mobileEnabled, parse } from "./auth";

const stateCookie = "surplus_google_state";
const grantCookie = "surplus_google_grant";
const opaque = () => randomBytes(32).toString("base64url");
const hash = (value:string) => createHash("sha256").update(value).digest("hex");
const challenge = (value:string) => createHash("sha256").update(value).digest("base64url");
const validOpaque = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const modeSchema = z.enum(["web","mobile"]);
const setupSchema = z.object({name:z.string().trim().min(2).max(100),role:z.enum(["INDIVIDUAL_DONOR","BUSINESS_DONOR","RECIPIENT","VOLUNTEER"]),city:z.enum(["Hyderabad","Mahabubnagar"]),area:z.string().trim().min(2).max(100)});
function origin(){
  const v=process.env.APP_ORIGIN||process.env.RENDER_EXTERNAL_URL||"http://127.0.0.1:4315";
  const u=new URL(v);
  if(u.protocol!=="https:"&&!(process.env.NODE_ENV!=="production"&&u.hostname==="127.0.0.1"))throw new Error("HTTPS required for Google OAuth");
  return u.origin;
}
function config(){
  const id=process.env.GOOGLE_CLIENT_ID,secret=process.env.GOOGLE_CLIENT_SECRET;
  if(!id||!secret)throw new NotFoundException("Google sign-in is not configured.");
  return {id,secret,redirect:origin()+"/api/auth/google/callback"};
}
export const googleConfigured=()=>!!(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET);
const cookieOptions=()=>({httpOnly:true,sameSite:"lax" as const,secure:publicDemo||process.env.NODE_ENV==="production",path:"/",maxAge:10*60000});
function equal(a:string,b:string){return a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
function mobileOnly(req:Request){
 if(!mobileEnabled||req.cookies?.[cookieName]!==undefined||req.headers.authorization!==undefined)throw new ForbiddenException("Mobile sign-in is unavailable.");
 const dev=process.env.NODE_ENV!=="production"?process.env.MOBILE_WEB_ORIGIN:undefined;
 if(req.headers.origin!==undefined&&req.headers.origin!==dev)throw new ForbiddenException("Mobile origin not allowed.");
}
export async function googleStart(req:Request,res:Response){
 const cfg=config();const mode=parse(modeSchema,req.query.mode??"web");
 const mobileChallenge=mode==="mobile"?parse(validOpaque,req.query.challenge):null;
 if(mode==="mobile"&&!mobileEnabled)throw new ForbiddenException("Mobile sign-in unavailable.");
 limit("google-start:"+req.ip,20);
 // Never log raw authorization codes nor store Google profile information.
 const state=opaque(),nonce=opaque(),verifier=opaque();
 await db.googleOAuthFlow.deleteMany({where:{expiresAt:{lt:new Date()}}});
 await db.googleOAuthFlow.create({data:{stateHash:hash(state),mode,nonce,verifier,mobileChallenge,expiresAt:new Date(Date.now()+10*60000)}});
 res.cookie(stateCookie,state,cookieOptions());
 const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 Object.entries({client_id:cfg.id,redirect_uri:cfg.redirect,response_type:"code",scope:"openid",state,nonce,code_challenge:challenge(verifier),code_challenge_method:"S256",prompt:"select_account"}).forEach(([k,v])=>url.searchParams.set(k,v));
 res.redirect(302,url.toString());
}
export async function googleCallback(req:Request,res:Response){
 let mode="web";
 try{
  const cfg=config();const state=validOpaque.parse(req.query.state);mode=(await db.googleOAuthFlow.findUnique({where:{stateHash:hash(state)},select:{mode:true}}))?.mode??"web";
  if(typeof req.cookies?.[stateCookie]!=="string"||!equal(req.cookies[stateCookie],state))throw new UnauthorizedException("Invalid Google sign-in state.");
  res.clearCookie(stateCookie,{path:"/"});
  const code=z.string().min(1).max(2048).parse(req.query.code);
  const flow=await db.googleOAuthFlow.findUnique({where:{stateHash:hash(state)}});
  if(!flow||flow.stage!=="PENDING"||flow.expiresAt<=new Date())throw new UnauthorizedException("Google sign-in expired.");
  const locked=await db.googleOAuthFlow.updateMany({where:{stateHash:flow.stateHash,stage:"PENDING",expiresAt:{gt:new Date()}},data:{stage:"EXCHANGING"}});
  if(locked.count!==1)throw new UnauthorizedException("Google sign-in was already used.");
  const client=new OAuth2Client(cfg.id,cfg.secret,cfg.redirect);
  const tok=await client.getToken({code,codeVerifier:flow.verifier,redirect_uri:cfg.redirect});
  if(!tok.tokens.id_token)throw new UnauthorizedException("Missing identity token.");
  const ticket=await client.verifyIdToken({idToken:tok.tokens.id_token,audience:cfg.id});
  const payload=ticket.getPayload();
  if(!payload?.sub||!equal(String(payload.nonce??""),flow.nonce))throw new UnauthorizedException("Google identity verification failed.");
  const subjectHash=hash("google:"+payload.sub);
  const existing=await db.user.findUnique({where:{googleSubjectHash:subjectHash}});
  if(existing?.suspended)throw new ForbiddenException("Account unavailable.");
  if(flow.mode==="web"&&existing){
   await db.googleOAuthFlow.delete({where:{stateHash:flow.stateHash}});
   await issueSession(existing,req,res);
   return res.redirect(303,origin()+"/workspace");
  }
  const grant=opaque();await db.googleOAuthFlow.update({where:{stateHash:flow.stateHash},data:{stage:"GRANTED",subjectHash,grantHash:hash(grant),verifier:"",nonce:"",expiresAt:new Date(Date.now()+5*60000)}});
  if(flow.mode==="mobile"){
    // A one-time grant is bound to the original native app's verifier.
    return res.redirect(303,"sharingsurplus://oauth?grant="+encodeURIComponent(grant));
  }
  res.cookie(grantCookie,grant,cookieOptions());return res.redirect(303,origin()+"/google-setup");
 }catch{
  res.clearCookie(stateCookie,{path:"/"});
  return res.redirect(303,mode==="mobile"?"sharingsurplus://oauth?error=signin_failed":origin()+"/login?google=failed");
 }
}
async function getGrant(raw:unknown,mode:string,proof?:string){
 const grant=parse(validOpaque,raw);
 const flow=await db.googleOAuthFlow.findUnique({where:{grantHash:hash(grant)}});
 if(!flow||flow.stage!=="GRANTED"||flow.mode!==mode||flow.expiresAt<=new Date()||!flow.subjectHash)throw new UnauthorizedException("Google sign-in expired. Try again.");
 if(mode==="mobile"&&(!proof||!flow.mobileChallenge||!equal(challenge(proof),flow.mobileChallenge)))throw new UnauthorizedException("Invalid mobile confirmation.");
 return flow;
}
export async function googleWebSetup(req:Request,res:Response,body:unknown){
 const flow=await getGrant(req.cookies?.[grantCookie],"web");const fields=parse(setupSchema,body);
 const user=await finishGrant(flow.stateHash,flow.subjectHash!,fields);
 res.clearCookie(grantCookie,{path:"/"});return issueSession(user,req,res);
}
export async function googleMobileFinish(req:Request,res:Response,body:unknown){
 mobileOnly(req); const input=parse(z.object({grant:validOpaque,verifier:validOpaque,setup:setupSchema.optional()}),body);
 const flow=await getGrant(input.grant,"mobile",input.verifier);
 const present=await db.user.findUnique({where:{googleSubjectHash:flow.subjectHash!}});
 if(!present&&!input.setup)return {needsSetup:true};
 const user=await finishGrant(flow.stateHash,flow.subjectHash!,input.setup);
 return issueSession(user,req,res,true);
}
async function finishGrant(stateHash:string,subjectHash:string,fields?:z.infer<typeof setupSchema>){
 return db.$transaction(async tx=>{
  const used=await tx.googleOAuthFlow.updateMany({where:{stateHash,stage:"GRANTED",expiresAt:{gt:new Date()}},data:{stage:"USED"}});
  if(used.count!==1)throw new UnauthorizedException("Google sign-in expired.");
  const old=await tx.user.findUnique({where:{googleSubjectHash:subjectHash}});
  if(old){if(old.suspended)throw new ForbiddenException("Account unavailable.");return old;}
  if(!fields)throw new BadRequestException("Choose a role before continuing.");
  // Public portfolio demo: no Google email or Google profile name is stored or displayed.
  return tx.user.create({data:{...fields,googleSubjectHash:subjectHash,email:"google-"+subjectHash.slice(0,40)+"@example.invalid",passwordHash:hashPassword(opaque())}});
 });
}
