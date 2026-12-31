import { SurplusApp } from "../components";
export default async function Page({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  return <SurplusApp path={(await params).path ?? []} />;
}
