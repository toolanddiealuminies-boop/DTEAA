// lib/alumniMeetStats.ts
// Pure types and deduplicated attendance stats helpers for Grand Trio Festival & ALUMNI MEET 2027.
// Kept free of Supabase/Vite imports so it can be unit-tested directly in Node.

export const MAX_FAMILY_MEMBERS = 20;

export type AttendanceStatus =
  | 'attending_without_family'
  | 'attending_with_family'
  | 'not_attending';

/** One T-shirt per attending alumnus. Must match the database check constraint. */
export const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL'] as const;
export type TshirtSize = (typeof TSHIRT_SIZES)[number];

export type WhatsAppRegistrantType = 'matched_alumni' | 'non_alumni';

export type WhatsAppMatchStatus =
  | 'none'
  | 'phone_and_year_matched'
  | 'ambiguous_phone_match'
  | 'match_declined'
  | 'verification_failed';

export interface AlumniEventRegistration {
  id: string;
  user_id: string;
  alumni_id: string;
  attendance_status: AttendanceStatus;
  family_member_count: number;
  total_participants: number;
  /** Null when not attending, or for responses saved before sizes were asked. */
  tshirt_size: TshirtSize | null;
  /** Optimistic concurrency token incremented on every update. */
  row_version?: number;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppEventRegistration {
  id: string;
  event_id: string;
  conversation_id: string;
  phone_e164: string;
  registrant_type: WhatsAppRegistrantType;
  matched_user_id: string | null;
  matched_alumni_id: string | null;
  match_status: WhatsAppMatchStatus;
  full_name: string;
  department: string;
  pass_out_year: string;
  attendance_status: Exclude<AttendanceStatus, 'not_attending'>;
  family_member_count: number;
  total_participants: number;
  tshirt_size: TshirtSize;
  registration_status: 'confirmed' | 'cancelled';
  registration_code: string;
  preferred_language: 'en' | 'ta';
  /** Optimistic concurrency token incremented on every update. */
  row_version?: number;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppRegistrationWithOverlap extends WhatsAppEventRegistration {
  overlapsWebRegistration: boolean;
}

export interface AttendanceStats {
  tshirtSizes: Record<TshirtSize, number>;
  tshirtMissing: number;
  responses: number;
  attending: number;
  notAttending: number;
  withoutFamily: number;
  withFamily: number;
  familyMembers: number;
  expectedAttendees: number;
}

export interface WhatsAppStats {
  total: number;
  matchedAlumni: number;
  nonAlumni: number;
  withoutFamily: number;
  withFamily: number;
  familyMembers: number;
  expectedAttendees: number;
  tshirtSizes: Record<TshirtSize, number>;
}

export interface CombinedAttendanceStats {
  web: AttendanceStats;
  whatsapp: WhatsAppStats;
  whatsappWithOverlap: WhatsAppRegistrationWithOverlap[];
  duplicateOverlapCount: number;
  combined: {
    registrations: number;
    attendingRegistrants: number;
    notAttending: number;
    withoutFamily: number;
    withFamily: number;
    familyMembers: number;
    expectedAttendees: number;
    tshirtSizes: Record<TshirtSize, number>;
    tshirtMissing: number;
  };
}

const emptyTshirtCounts = (): Record<TshirtSize, number> =>
  Object.fromEntries(TSHIRT_SIZES.map(size => [size, 0])) as Record<TshirtSize, number>;

/** Stops spreadsheet apps from running text (even with leading spaces) as a formula. */
export const toSafeCell = (value: string): string =>
  (/^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : value);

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

export type RegistrationWriteError = { code?: string; message?: string };

export interface EventRegistrationsQueryResult<T> {
  data: T | null;
  error: RegistrationWriteError | null;
}

export interface EventRegistrationsTableClient<T = AlumniEventRegistration> {
  update(payload: Record<string, unknown>): {
    eq(column: string, value: string | number): {
      eq(column: string, value: string | number): {
        eq(column: string, value: string | number): {
          eq(column: string, value: string | number): {
            select(columns: string): {
              maybeSingle(): Promise<EventRegistrationsQueryResult<T>>;
            };
          };
        };
      };
    };
  };
  insert(payload: Record<string, unknown>): {
    select(columns: string): {
      single(): Promise<EventRegistrationsQueryResult<T>>;
    };
  };
}

export const computeTotalAttendees = (
  status: AttendanceStatus,
  familyMembers: number,
): number => {
  if (status === 'not_attending') return 0;
  return status === 'attending_with_family' ? 1 + familyMembers : 1;
};

/**
 * Source-safe website registration write helper with optimistic concurrency.
 * Kept pure (no Supabase/Vite imports) so it can be unit-tested directly under Deno/Node.
 */
export const saveEventRegistrationWithClient = async (params: {
  table: EventRegistrationsTableClient<AlumniEventRegistration>;
  eventSlug: string;
  columns: string;
  userId: string;
  alumniId: string;
  status: AttendanceStatus;
  familyMembers: number;
  tshirtSize: TshirtSize | null;
  existingRegistration?: Pick<AlumniEventRegistration, 'id' | 'row_version'> | null;
  toError: (error: RegistrationWriteError, fallback: string) => Error;
}): Promise<AlumniEventRegistration> => {
  const {
    table,
    eventSlug,
    columns,
    userId,
    alumniId,
    status,
    familyMembers,
    tshirtSize,
    existingRegistration,
    toError,
  } = params;

  const payload = {
    attendance_status: status,
    attending: status !== 'not_attending',
    family_member_count: familyMembers,
    total_participants: computeTotalAttendees(status, familyMembers),
    tshirt_size: status === 'not_attending' ? null : tshirtSize,
  };

  if (existingRegistration?.id && typeof existingRegistration.row_version === 'number') {
    const { data, error } = await table
      .update(payload)
      .eq('id', existingRegistration.id)
      .eq('user_id', userId)
      .eq('event_id', eventSlug)
      .eq('row_version', existingRegistration.row_version)
      .select(columns)
      .maybeSingle();
    if (error) {
      throw toError(error, 'Could not save your registration. Please try again.');
    }
    if (!data) {
      throw new ConcurrencyConflictError();
    }
    return data;
  }

  const { data, error } = await table
    .insert({
      user_id: userId,
      alumni_id: alumniId,
      event_id: eventSlug,
      ...payload,
    })
    .select(columns)
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new ConcurrencyConflictError();
    }
    throw toError(error, 'Could not save your registration. Please try again.');
  }
  if (!data) {
    throw toError(
      { message: 'Empty registration result' },
      'Could not save your registration. Please try again.',
    );
  }
  return data;
};

export const getAttendanceStats = (
  registrations: AlumniEventRegistration[],
): AttendanceStats => {
  const count = (status: AttendanceStatus) =>
    registrations.filter(r => r.attendance_status === status).length;
  const withoutFamily = count('attending_without_family');
  const withFamily = count('attending_with_family');
  const attending = withoutFamily + withFamily;
  const familyMembers = registrations.reduce((sum, r) => sum + r.family_member_count, 0);
  const tshirtSizes = Object.fromEntries(
    TSHIRT_SIZES.map(size => [size, registrations.filter(r => r.tshirt_size === size).length]),
  ) as Record<TshirtSize, number>;
  const tshirtMissing = registrations.filter(
    r => r.attendance_status !== 'not_attending' && !r.tshirt_size,
  ).length;
  return {
    tshirtSizes,
    tshirtMissing,
    responses: registrations.length,
    attending,
    notAttending: count('not_attending'),
    withoutFamily,
    withFamily,
    familyMembers,
    expectedAttendees: attending + familyMembers,
  };
};

/**
 * Combines website and WhatsApp registrations while excluding any confirmed
 * WhatsApp registration whose matched_user_id already has an attending website
 * registration so an alumnus is never double-counted.
 */
export const getCombinedAttendanceStats = (
  webRegistrations: AlumniEventRegistration[],
  whatsappRegistrations: WhatsAppEventRegistration[],
): CombinedAttendanceStats => {
  const activeWhatsapp = whatsappRegistrations.filter(
    r => r.registration_status === 'confirmed',
  );
  const web = getAttendanceStats(webRegistrations);

  const attendingWebUserIds = new Set(
    webRegistrations
      .filter(r => r.attendance_status !== 'not_attending')
      .map(r => r.user_id),
  );

  const whatsappWithOverlap: WhatsAppRegistrationWithOverlap[] = activeWhatsapp.map(r => ({
    ...r,
    overlapsWebRegistration: Boolean(
      r.matched_user_id && attendingWebUserIds.has(r.matched_user_id),
    ),
  }));

  const waTshirts = emptyTshirtCounts();
  let waMatchedAlumni = 0;
  let waNonAlumni = 0;
  let waWithoutFamily = 0;
  let waWithFamily = 0;
  let waFamilyMembers = 0;
  let waExpectedAttendees = 0;

  const combinedTshirts: Record<TshirtSize, number> = { ...web.tshirtSizes };
  let duplicateOverlapCount = 0;
  let nonOverlappingWaCount = 0;
  let nonOverlappingWaWithoutFamily = 0;
  let nonOverlappingWaWithFamily = 0;
  let nonOverlappingWaFamilyMembers = 0;
  let nonOverlappingWaExpected = 0;

  for (const r of whatsappWithOverlap) {
    if (r.registrant_type === 'matched_alumni') waMatchedAlumni += 1;
    else waNonAlumni += 1;

    if (r.attendance_status === 'attending_with_family') waWithFamily += 1;
    else waWithoutFamily += 1;

    waFamilyMembers += r.family_member_count;
    waExpectedAttendees += r.total_participants;
    waTshirts[r.tshirt_size] = (waTshirts[r.tshirt_size] ?? 0) + 1;

    if (r.overlapsWebRegistration) {
      duplicateOverlapCount += 1;
      continue;
    }

    nonOverlappingWaCount += 1;
    if (r.attendance_status === 'attending_with_family') nonOverlappingWaWithFamily += 1;
    else nonOverlappingWaWithoutFamily += 1;
    nonOverlappingWaFamilyMembers += r.family_member_count;
    nonOverlappingWaExpected += r.total_participants;
    combinedTshirts[r.tshirt_size] = (combinedTshirts[r.tshirt_size] ?? 0) + 1;
  }

  return {
    web,
    whatsapp: {
      total: whatsappWithOverlap.length,
      matchedAlumni: waMatchedAlumni,
      nonAlumni: waNonAlumni,
      withoutFamily: waWithoutFamily,
      withFamily: waWithFamily,
      familyMembers: waFamilyMembers,
      expectedAttendees: waExpectedAttendees,
      tshirtSizes: waTshirts,
    },
    whatsappWithOverlap,
    duplicateOverlapCount,
    combined: {
      registrations: web.responses + nonOverlappingWaCount,
      attendingRegistrants: web.attending + nonOverlappingWaCount,
      notAttending: web.notAttending,
      withoutFamily: web.withoutFamily + nonOverlappingWaWithoutFamily,
      withFamily: web.withFamily + nonOverlappingWaWithFamily,
      familyMembers: web.familyMembers + nonOverlappingWaFamilyMembers,
      expectedAttendees: web.expectedAttendees + nonOverlappingWaExpected,
      tshirtSizes: combinedTshirts,
      tshirtMissing: web.tshirtMissing,
    },
  };
};
