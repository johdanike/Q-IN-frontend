export type Role = 'NATIVE' | 'ADMIN' | 'SUPER_ADMIN'

export type QueueEntryStatus = 'WAITING' | 'SERVED' | 'SKIPPED'

export interface User {
  id: string
  name: string
  email: string
  role: Role
  emailVerified: boolean
  createdAt: string
  /** Profile picture URL from backend. */
  profilePictureUrl?: string | null
  /** Legacy/local avatar (data URL or URL). */
  avatar?: string
  cohortId?: string | null
  cohortName?: string | null
}

export interface QueueEntry {
  id: string
  userId?: string
  /** Place in line as the server counts it, starting at 1. */
  position?: number
  /** When an admin called this person to the front. */
  calledAt?: string | null
  name: string
  joinedAt: string
  status: QueueEntryStatus
  /** Profile picture URL or legacy avatar. */
  avatar?: string
  role?: string
  gender?: string
  cohort?: string
  whatsAppNumber?: string
  checkedIn?: boolean
}

export interface Queue {
  id: string
  name: string
  cohortId?: string | null
  description: string
  capacity: number
  isOpen: boolean
  isFull?: boolean
  recurring?: boolean
  queueDate?: string | null
  avgServiceMinutes: number
  /** Service time in minutes (for service timer). */
  serviceTimeMinutes?: number
  /** Grace period in minutes (for service timer). */
  gracePeriodMinutes?: number
  /** Daily opening and closing times as "HH:mm", Lagos time. */
  opensAt?: string
  closesAt?: string
  /** Short code members enter (or scan as a QR) to join. */
  joinCode?: string
  /** People in line. Loaded on demand; use `currentOccupants` for counts. */
  entries: QueueEntry[]
  createdAt: string
  /** Real-time occupancy from backend */
  currentOccupants?: number
  availableSpace?: number
}

export interface Cohort {
  id: string
  name: string
  description: string
  /** From the server; missing until it answers. */
  memberCount?: number
  createdAt: string
  isActive?: boolean
}

export interface AppNotification {
  id: string
  /** In-app page this notification is about. */
  link?: string
  title: string
  message: string
  type: 'QUEUE' | 'SYSTEM' | 'ADMIN'
  read: boolean
  createdAt: string
}

export interface AdminRecord {
  id: string
  name?: string
  email: string
  role: Role
  /** @deprecated Use `active` instead. Kept for backward compatibility. */
  status?: 'ACTIVE' | 'SUSPENDED'
  lastLoginAt?: string | null
  /** Whether the admin has a bound device. */
  hasBoundDevice?: boolean
  /** Name of the bound device (e.g., "Chrome on Android"). */
  deviceName?: string | null
  /** ISO timestamp when the device was bound. */
  deviceBoundAt?: string | null
  /** Admin's first name */
  firstName?: string
  /** Admin's last name */
  lastName?: string
  /** Admin's username (backend field: `username`) */
  username?: string
  /** @deprecated Use `username` instead. */
  userName?: string
  /** Admin's phone number */
  phoneNumber?: string
  /** Admin's WhatsApp number (backend field: `whatsAppNumber`) */
  whatsAppNumber?: string | null
  /** @deprecated Use `whatsAppNumber` instead. */
  whatsappNumber?: string | null
  /** Admin's gender */
  gender?: 'MALE' | 'FEMALE'
  /** Whether the admin is active (backend field: `active`) */
  active?: boolean
  /** Whether the admin is verified */
  verified?: boolean
  /** Whether the admin is currently logged in */
  loggedIn?: boolean
  /** Whether the admin is in a queue */
  inQueue?: boolean
  /** Whether the admin is checked in */
  checkedIn?: boolean
  /** Admin's position in queue */
  numberInQueue?: number
  /** Admin's profile picture URL */
  profilePictureUrl?: string
  /** Admin's cohort ID */
  cohortId?: string | null
  /** Admin's cohort name */
  cohortName?: string
  /** Admin's creation timestamp */
  createdAt?: string
}

/** The signed-in user's place in line, as last reported by the server. */
export interface ActiveTicket {
  queueId: string
  entryId: string
  joinedAt: string
  position: number
  checkedIn: boolean
  called: boolean
  estimatedWaitMinutes: number
}
