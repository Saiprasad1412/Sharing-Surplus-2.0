export type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  verification: string;
  city: string;
  area: string;
  capacity: number;
  approxLat?: number | null;
  approxLng?: number | null;
  serviceRadiusKm: number;
  dietary: string;
  available: boolean;
  suspended: boolean;
};
export type Donation = {
  id: string;
  groupId?: string | null;
  recurringSchedule?: {
    id: string;
    cadence: string;
    nextAt: string;
    active: boolean;
    lastDraftId?: string | null;
  } | null;
  name: string;
  description: string;
  category: string;
  dietary: string;
  total: number;
  available: number;
  preparedAt: string;
  pickupFrom: string;
  pickupUntil: string;
  consumeBy: string;
  city: string;
  area: string;
  storage: string;
  temperature: string;
  packaging: string;
  allergens: string;
  status: string;
  batch?: string | null;
  donor?: { name: string; verification: string };
  donorId?: string;
  location?: string;
  approxLat?: number | null;
  approxLng?: number | null;
  score?: number;
  reason?: string;
  photoKey?: string | null;
  distanceKm?: number | null;
};
export type Impact = {
  demo: boolean;
  meals: number;
  deliveries: number;
  available: number;
  recipients: number;
  volunteers: number;
};
export type Allocation = {
  id: string;
  quantity: number;
  confirmedQuantity?: number | null;
  status: string;
  recipientId: string;
  dropoffAddress?: string | null;
  createdAt: string;
  donation: Donation;
  recipient: { name: string; city: string; area: string };
  delivery?: {
    status: string;
    volunteerId: string | null;
    volunteer?: { name: string } | null;
  } | null;
  events?: { state: string; createdAt: string; note?: string | null }[];
};
export type PickupJob = {
  id: string;
  distanceKm?: number | null;
  quantity: number;
  status: string;
  donation: Donation;
  recipient: { city: string; area: string };
};
export type FoodRequest = {
  id: string;
  category: string;
  quantity: number;
  neededBy: string;
  notes: string;
  status: string;
};
export type Notification = {
  id: string;
  text: string;
  createdAt: string;
  readAt: string | null;
};
export type Incident = {
  id: string;
  description: string;
  status: string;
  createdAt: string;
};
export type AuditEntry = {
  action: string;
  target: string;
  createdAt: string;
  actor: { name: string };
};
export type Message = {
  id: string;
  text: string;
  createdAt: string;
  sender: { id: string; name: string };
};
export type Dashboard = {
  user: User;
  donations: Donation[];
  allocations: Allocation[];
  jobs: PickupJob[];
  requests: FoodRequest[];
  notifications: Notification[];
  users: User[];
  incidents: Incident[];
  audit: AuditEntry[];
  demo: boolean;
};
