// lib/alumniMeet.ts
// Single source of event data and registration rules for ALUMNI MEET 2027.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import {
  MAX_FAMILY_MEMBERS,
  TSHIRT_SIZES,
  getAttendanceStats,
  getCombinedAttendanceStats,
  toSafeCell,
  type AlumniEventRegistration,
  type AttendanceStats,
  type AttendanceStatus,
  type CombinedAttendanceStats,
  type TshirtSize,
  type WhatsAppEventRegistration,
  type WhatsAppMatchStatus,
  type WhatsAppRegistrantType,
  type WhatsAppRegistrationWithOverlap,
  type WhatsAppStats,
} from './alumniMeetStats';

export {
  MAX_FAMILY_MEMBERS,
  TSHIRT_SIZES,
  getAttendanceStats,
  getCombinedAttendanceStats,
  toSafeCell,
  type AlumniEventRegistration,
  type AttendanceStats,
  type AttendanceStatus,
  type CombinedAttendanceStats,
  type TshirtSize,
  type WhatsAppEventRegistration,
  type WhatsAppMatchStatus,
  type WhatsAppRegistrantType,
  type WhatsAppRegistrationWithOverlap,
  type WhatsAppStats,
};

/** Slug in public.events; also stored in event_registrations.event_id. */
export const ALUMNI_MEET_SLUG = 'alumni-meet-2027';
export const EVENT_REGISTRATION_PATH = '/event-registration';

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  attending_without_family: 'Yes, I will attend without family.',
  attending_with_family: 'Yes, I will attend with family.',
  not_attending: 'No, I will not be attending.',
};

export interface AlumniEvent {
  id: string;
  slug: string;
  title: string;
  date: string; // YYYY-MM-DD
  location: string | null;
  description: string | null;
  registration_deadline: string | null;
  banner_url: string | null;
}

const EVENT_COLUMNS = 'id, slug, title, date, location, description, registration_deadline, banner_url';
const REGISTRATION_COLUMNS =
  'id, user_id, alumni_id, attendance_status, family_member_count, total_participants, tshirt_size, row_version, created_at, updated_at';
const WHATSAPP_REGISTRATION_COLUMNS =
  'id, event_id, conversation_id, phone_e164, registrant_type, matched_user_id, matched_alumni_id, match_status, full_name, department, pass_out_year, attendance_status, family_member_count, total_participants, tshirt_size, registration_status, registration_code, preferred_language, row_version, created_at, updated_at';

export const CONCURRENCY_CONFLICT_MESSAGE =
  'Your registration was updated elsewhere (for example, via WhatsApp). Please reload to review the latest details before saving.';

export class ConcurrencyConflictError extends Error {
  readonly isConcurrencyConflict = true;

  constructor(message = CONCURRENCY_CONFLICT_MESSAGE) {
    super(message);
    this.name = 'ConcurrencyConflictError';
  }
}

export const isConcurrencyConflictError = (err: unknown): boolean =>
  err instanceof ConcurrencyConflictError ||
  (typeof err === 'object' &&
    err !== null &&
    'isConcurrencyConflict' in err &&
    (err as { isConcurrencyConflict?: unknown }).isConcurrencyConflict === true);

// --- Rules -----------------------------------------------------------------

export const getTotalAttendees = (status: AttendanceStatus, familyMembers: number): number => {
  if (status === 'not_attending') return 0;
  return status === 'attending_with_family' ? 1 + familyMembers : 1;
};

/** Returns the family member count, or null if the text is not a valid count. */
export const parseFamilyCount = (value: string): number | null => {
  if (!/^\d+$/.test(value.trim())) return null;
  const count = Number(value);
  return count >= 1 && count <= MAX_FAMILY_MEMBERS ? count : null;
};

/** End of the event day in IST. */
const getEventEnd = (event: AlumniEvent): number =>
  new Date(`${event.date}T00:00:00+05:30`).getTime() + 24 * 60 * 60 * 1000;

export const isEventOver = (event: AlumniEvent): boolean => Date.now() > getEventEnd(event);

/** Without a deadline, responses close at the end of the event day (IST). */
const getClosingTime = (event: AlumniEvent): number =>
  event.registration_deadline ? new Date(event.registration_deadline).getTime() : getEventEnd(event);

export const isRegistrationOpen = (event: AlumniEvent): boolean => Date.now() <= getClosingTime(event);

// --- Formatting ------------------------------------------------------------

/** "17 January 2027 (Sunday)" */
export const formatEventDate = (date: string): string => {
  const value = new Date(`${date}T00:00:00Z`);
  const day = value.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  const weekday = value.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  return `${day} (${weekday})`;
};

/** Event times are always shown in IST, wherever the member is. */
export const formatDateTime = (timestamp: string): string =>
  `${new Date(timestamp).toLocaleString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
  })} IST`;

// --- Data access -----------------------------------------------------------

/** Turns a Supabase error into a message that is safe to show to a member. */
export const toUserError = (error: { code?: string; message?: string }, fallback: string): Error => {
  console.error(fallback, error);
  // P0001 is raised by the database rules and is already written for members.
  if (error.code === 'P0001' && error.message) return new Error(error.message);
  if (/failed to fetch|network|load failed/i.test(error.message || '')) {
    return new Error('Could not reach the server. Check your internet connection and try again.');
  }
  return new Error(fallback);
};

export const fetchAlumniMeet = async (): Promise<AlumniEvent | null> => {
  const { data, error } = await supabase
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('slug', ALUMNI_MEET_SLUG)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw toUserError(error, 'Could not load the event details. Please try again.');
  return data as AlumniEvent | null;
};

const fetchOwnRegistration = async (userId: string): Promise<AlumniEventRegistration | null> => {
  const { data, error } = await supabase
    .from('event_registrations')
    .select(REGISTRATION_COLUMNS)
    .eq('event_id', ALUMNI_MEET_SLUG)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw toUserError(error, 'Could not load your registration. Please try again.');
  return data as AlumniEventRegistration | null;
};

/** Creates or updates the member's single registration for the event. */
export const saveRegistration = async (
  userId: string,
  alumniId: string,
  status: AttendanceStatus,
  familyMembers: number,
  tshirtSize: TshirtSize | null,
  existingRegistration?: Pick<AlumniEventRegistration, 'id' | 'row_version'> | null,
): Promise<AlumniEventRegistration> => {
  const payload = {
    attendance_status: status,
    attending: status !== 'not_attending',
    family_member_count: familyMembers,
    total_participants: getTotalAttendees(status, familyMembers),
    tshirt_size: status === 'not_attending' ? null : tshirtSize,
  };

  if (existingRegistration?.id && typeof existingRegistration.row_version === 'number') {
    const { data, error } = await supabase
      .from('event_registrations')
      .update(payload)
      .eq('id', existingRegistration.id)
      .eq('user_id', userId)
      .eq('event_id', ALUMNI_MEET_SLUG)
      .eq('row_version', existingRegistration.row_version)
      .select(REGISTRATION_COLUMNS)
      .maybeSingle();
    if (error) throw toUserError(error, 'Could not save your registration. Please try again.');
    if (!data) throw new ConcurrencyConflictError();
    return data as AlumniEventRegistration;
  }

  const { data, error } = await supabase
    .from('event_registrations')
    .upsert(
      {
        user_id: userId,
        alumni_id: alumniId,
        event_id: ALUMNI_MEET_SLUG,
        ...payload,
      },
      { onConflict: 'user_id,event_id' },
    )
    .select(REGISTRATION_COLUMNS)
    .single();
  if (error) throw toUserError(error, 'Could not save your registration. Please try again.');
  return data as AlumniEventRegistration;
};

/** Admin only: RLS returns other members' rows only to administrators. */
export const fetchAllRegistrations = async (): Promise<AlumniEventRegistration[]> => {
  const { data, error } = await supabase
    .from('event_registrations')
    .select(REGISTRATION_COLUMNS)
    .eq('event_id', ALUMNI_MEET_SLUG)
    .order('updated_at', { ascending: false });
  if (error) throw toUserError(error, 'Could not load registrations. Please try again.');
  return (data || []) as AlumniEventRegistration[];
};

/** Admin only: RLS returns WhatsApp registration rows only to administrators. */
export const fetchAllWhatsAppRegistrations = async (): Promise<WhatsAppEventRegistration[]> => {
  const { data, error } = await supabase
    .from('event_whatsapp_registrations')
    .select(WHATSAPP_REGISTRATION_COLUMNS)
    .eq('event_id', ALUMNI_MEET_SLUG)
    .eq('registration_status', 'confirmed')
    .order('created_at', { ascending: false });
  if (error) throw toUserError(error, 'Could not load WhatsApp registrations. Please try again.');
  return (data || []) as WhatsAppEventRegistration[];
};

/** Admin only: enforced by the "Admins can manage events" policy. */
export const updateAlumniMeet = async (
  changes: Pick<AlumniEvent, 'description' | 'registration_deadline'>,
): Promise<AlumniEvent> => {
  const { data, error } = await supabase
    .from('events')
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq('slug', ALUMNI_MEET_SLUG)
    .select(EVENT_COLUMNS)
    .single();
  if (error) throw toUserError(error, 'Could not save the event settings. Please try again.');
  return data as AlumniEvent;
};

/** Event plus the signed-in member's registration, shared by every screen. */
export const useAlumniMeet = (userId?: string) => {
  const [event, setEvent] = useState<AlumniEvent | null>(null);
  const [registration, setRegistration] = useState<AlumniEventRegistration | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setRegistration(null);

    (async () => {
      try {
        const loadedEvent = await fetchAlumniMeet();
        if (!active) return;
        setEvent(loadedEvent);
        if (loadedEvent && userId) {
          const loadedRegistration = await fetchOwnRegistration(userId);
          if (active) setRegistration(loadedRegistration);
        }
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => { active = false; };
  }, [userId, attempt]);

  const reload = useCallback(() => setAttempt(n => n + 1), []);

  return { event, registration, setRegistration, loading, error, reload };
};
