import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Calendar, CheckCircle, Heart, Loader2, MapPin, Sparkles } from 'lucide-react';
import { Button, Card } from '../ui';
import DonationPopup from './DonationPopup';
import type { UserData } from '../../types';
import {
  ATTENDANCE_LABELS,
  MAX_FAMILY_MEMBERS,
  TSHIRT_SIZES,
  formatDateTime,
  formatEventDate,
  getTotalAttendees,
  isEventOver,
  isRegistrationOpen,
  parseFamilyCount,
  saveRegistration,
  useAlumniMeet,
  type AlumniEvent,
  type AlumniEventRegistration,
  type AttendanceStatus,
  type TshirtSize,
} from '../../lib/alumniMeet';

interface EventRegistrationPageProps {
  userData: UserData;
  sessionEmail?: string;
  onBack: () => void;
}

const FAMILY_COUNT_ERROR = `Enter a whole number from 1 to ${MAX_FAMILY_MEMBERS}.`;
const TSHIRT_ERROR = 'Choose your T-shirt size.';

const AttendeeTable: React.FC<{ alumni: number; family: number | null; total: number | null }> = ({
  alumni,
  family,
  total,
}) => (
  <table className="w-full text-left">
    <caption className="sr-only">Attendee summary</caption>
    <tbody>
      {([
        ['Alumni', alumni],
        ['Family members', family],
      ] as const).map(([label, value]) => (
        <tr key={label} className="border-b border-light-border">
          <th scope="row" className="py-3 text-sm font-medium text-light-text-secondary">
            {label}
          </th>
          <td className="py-3 text-right font-bold text-navy-900 tabular-nums">{value ?? '–'}</td>
        </tr>
      ))}
      <tr>
        <th scope="row" className="pt-3.5 text-sm font-extrabold text-navy-900">
          Total attendees
        </th>
        <td className="pt-3.5 text-right text-2xl font-extrabold text-navy-900 tabular-nums">
          {total ?? '–'}
        </td>
      </tr>
    </tbody>
  </table>
);

const EventHeader: React.FC<{ event: AlumniEvent }> = ({ event }) => (
  <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 text-white p-6 sm:p-8 shadow-navy border border-navy-700/60">
    <div className="absolute inset-0 bg-grid-subtle opacity-30 pointer-events-none" aria-hidden="true" />
    <div className="relative">
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold/15 border border-gold/40 text-gold-light text-xs font-bold uppercase tracking-[0.12em] mb-3">
        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
        Official RSVP
      </span>
      <h1 className="text-2xl sm:text-3xl font-extrabold font-heading mb-4">{event.title}</h1>
      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 font-semibold text-sm">
        <p className="flex items-center gap-2 bg-white/10 border border-white/15 px-3.5 py-2 rounded-xl">
          <Calendar className="w-4 h-4 text-gold-light shrink-0" aria-hidden="true" />
          {formatEventDate(event.date)}
        </p>
        {event.location && (
          <p className="flex items-center gap-2 bg-white/10 border border-white/15 px-3.5 py-2 rounded-xl">
            <MapPin className="w-4 h-4 text-gold-light shrink-0" aria-hidden="true" />
            {event.location}
          </p>
        )}
      </div>
    </div>
  </div>
);

const SavedRegistration: React.FC<{
  event: AlumniEvent;
  registration: AlumniEventRegistration;
  justSaved: boolean;
  onEdit: () => void;
  onBack: () => void;
}> = ({ event, registration, justSaved, onEdit, onBack }) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isOpen = isRegistrationOpen(event);
  const isAttending = registration.attendance_status !== 'not_attending';

  useEffect(() => {
    if (justSaved) headingRef.current?.focus();
  }, [justSaved]);

  return (
    <Card padding="lg">
      <div className="flex items-start gap-3.5 mb-6 p-4 rounded-2xl bg-success-bg border border-success-border">
        <CheckCircle className="w-6 h-6 text-success shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="text-lg sm:text-xl font-bold text-success-text font-heading focus:outline-none">
            {!justSaved ? 'Your registration' : isAttending ? 'Registration successful' : 'Response saved'}
          </h2>
          <p className="text-sm text-success-text/90 mt-0.5">
            {isAttending
              ? `See you at ${event.location || event.title} on ${formatEventDate(event.date)}.`
              : `Thank you for letting us know. We will miss you at ${event.title}.`}
          </p>
        </div>
      </div>

      <p className="text-xs font-bold uppercase tracking-wider text-light-text-muted">Your response</p>
      <p className="font-bold text-navy-900 mb-5 mt-1">{ATTENDANCE_LABELS[registration.attendance_status]}</p>
      <div className="bg-light-bg border border-light-border rounded-2xl p-5">
        <AttendeeTable
          alumni={isAttending ? 1 : 0}
          family={registration.family_member_count}
          total={registration.total_participants}
        />
      </div>
      {isAttending && (
        <p className="mt-4 text-sm">
          <span className="text-light-text-secondary">T-shirt size: </span>
          {registration.tshirt_size ? (
            <span className="inline-block ml-1 px-2.5 py-0.5 rounded-full bg-gold-soft border border-gold/40 font-bold text-gold-dark">
              {registration.tshirt_size}
            </span>
          ) : (
            <span className="font-semibold text-error-text">
              Not chosen yet.{isOpen ? ' Select Update response to add it.' : ''}
            </span>
          )}
        </p>
      )}

      <p className="text-xs text-light-text-muted mt-6 leading-relaxed">
        Last updated {formatDateTime(registration.updated_at)}.{' '}
        {!isOpen
          ? 'Registration has closed, so this response can no longer be changed.'
          : event.registration_deadline
            ? `You can change your response until ${formatDateTime(event.registration_deadline)}.`
            : 'You can change your response until the event.'}
      </p>
      <div className="flex flex-col sm:flex-row gap-3 mt-6">
        {isOpen && (
          <Button size="lg" onClick={onEdit}>
            Update response
          </Button>
        )}
        <Button size="lg" variant="outline" onClick={onBack}>
          Go back
        </Button>
      </div>
    </Card>
  );
};

const RegistrationFormCard: React.FC<{
  userData: UserData;
  sessionEmail?: string;
  registration: AlumniEventRegistration | null;
  onSaved: (registration: AlumniEventRegistration) => void;
  onCancel?: () => void;
}> = ({ userData, sessionEmail, registration, onSaved, onCancel }) => {
  const [status, setStatus] = useState<AttendanceStatus | null>(registration?.attendance_status ?? null);
  const [familyInput, setFamilyInput] = useState(
    registration?.family_member_count ? String(registration.family_member_count) : ''
  );
  const [tshirtSize, setTshirtSize] = useState<TshirtSize | null>(registration?.tshirt_size ?? null);
  const [statusError, setStatusError] = useState('');
  const [familyError, setFamilyError] = useState('');
  const [tshirtError, setTshirtError] = useState('');
  const tshirtRef = useRef<HTMLFieldSetElement>(null);
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);
  const familyRef = useRef<HTMLInputElement>(null);

  const withFamily = status === 'attending_with_family';
  const isAttending = status !== null && status !== 'not_attending';
  const familyCount = withFamily ? parseFamilyCount(familyInput) : 0;
  const total = status && familyCount !== null ? getTotalAttendees(status, familyCount) : null;

  const name = `${userData.personal.firstName} ${userData.personal.lastName}`.trim();
  const email = userData.personal.email || sessionEmail || '';
  const details = [
    ['Name', name],
    ['Registered email', email],
    ['Alumni ID', userData.alumniId],
  ];

  const selectStatus = (next: AttendanceStatus) => {
    setStatus(next);
    setStatusError('');
    setFamilyError('');
    setTshirtError('');
    if (next !== 'attending_with_family') setFamilyInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setSubmitError('');

    if (!status) {
      setStatusError('Choose whether you will be attending.');
      return;
    }
    if (familyCount === null) {
      setFamilyError(FAMILY_COUNT_ERROR);
      familyRef.current?.focus();
      return;
    }
    if (isAttending && !tshirtSize) {
      setTshirtError(TSHIRT_ERROR);
      tshirtRef.current?.querySelector('input')?.focus();
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      onSaved(
        await saveRegistration(
          userData.id,
          userData.alumniId,
          status,
          familyCount,
          isAttending ? tshirtSize : null
        )
      );
    } catch (err) {
      setSubmitError((err as Error).message);
      setSaving(false);
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <Card padding="lg">
      <form onSubmit={handleSubmit} noValidate className="space-y-8">
        <section aria-labelledby="alumni-details">
          <h2 id="alumni-details" className="text-lg font-bold text-navy-900 font-heading mb-4">
            Your details
          </h2>
          <dl className="grid sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-light-bg border border-light-border">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wider text-light-text-muted">{label}</dt>
                <dd className="text-sm font-bold text-navy-900 break-words mt-1">
                  {value || 'Not in your profile'}
                </dd>
              </div>
            ))}
          </dl>
          {(!name || !email) && (
            <p className="text-xs text-light-text-muted mt-3">
              You can still register. Please complete your profile from the dashboard so organizers can identify you.
            </p>
          )}
        </section>

        <fieldset disabled={saving} aria-describedby={statusError ? 'attendance-error' : undefined}>
          <legend className="text-lg font-bold text-navy-900 font-heading mb-4">
            Will you be attending ALUMNI MEET 2027?
          </legend>
          <div className="space-y-3">
            {(Object.keys(ATTENDANCE_LABELS) as AttendanceStatus[]).map((option) => {
              const checked = status === option;
              return (
                <label
                  key={option}
                  className={`flex items-center gap-3.5 p-4 rounded-xl border-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 ${
                    checked
                      ? 'border-navy-900 bg-navy-900/5 shadow-sm'
                      : 'border-light-border bg-white hover:border-navy-900/35'
                  }`}
                >
                  <input
                    type="radio"
                    name="attendance"
                    value={option}
                    checked={checked}
                    onChange={() => selectStatus(option)}
                    className="w-4.5 h-4.5 accent-[#0B1F3A] shrink-0"
                  />
                  <span className={`font-semibold text-sm sm:text-base ${checked ? 'text-navy-900' : 'text-light-text-primary'}`}>
                    {ATTENDANCE_LABELS[option]}
                  </span>
                </label>
              );
            })}
          </div>
          {statusError && (
            <p id="attendance-error" role="alert" className="text-error-text text-sm font-medium mt-2">
              {statusError}
            </p>
          )}
        </fieldset>

        {withFamily && (
          <div>
            <label htmlFor="family-count" className="block text-sm font-bold text-navy-900 mb-1">
              Number of accompanying family members
            </label>
            <p id="family-hint" className="text-xs text-light-text-muted mb-2.5">
              Do not count yourself.
            </p>
            <input
              ref={familyRef}
              id="family-count"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={familyInput}
              disabled={saving}
              onChange={(e) => {
                setFamilyInput(e.target.value);
                setFamilyError('');
              }}
              onBlur={() => {
                if (familyInput && familyCount === null) setFamilyError(FAMILY_COUNT_ERROR);
              }}
              aria-invalid={!!familyError}
              aria-describedby={familyError ? 'family-hint family-error' : 'family-hint'}
              className="w-28 px-4 py-3 text-lg font-bold text-navy-900 tabular-nums bg-light-bg border border-light-border rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent"
            />
            {familyError && (
              <p id="family-error" role="alert" className="text-error-text text-sm font-medium mt-2">
                {familyError}
              </p>
            )}
          </div>
        )}

        {isAttending && (
          <fieldset
            ref={tshirtRef}
            disabled={saving}
            aria-describedby={tshirtError ? 'tshirt-hint tshirt-error' : 'tshirt-hint'}
          >
            <legend className="text-sm font-bold text-navy-900 mb-1">Your T-shirt size</legend>
            <p id="tshirt-hint" className="text-xs text-light-text-muted mb-3">
              Each attending alumnus gets one ALUMNI MEET 2027 T-shirt.
            </p>
            <div className="flex flex-wrap gap-2.5">
              {TSHIRT_SIZES.map((size) => {
                const active = tshirtSize === size;
                return (
                  <label
                    key={size}
                    className={`flex items-center justify-center min-w-[4.25rem] px-4 py-3 rounded-xl border-2 cursor-pointer font-bold text-sm transition-all focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 ${
                      active
                        ? 'border-gold bg-navy-900 text-gold-light shadow-sm'
                        : 'border-light-border bg-white text-navy-900 hover:border-navy-900/40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="tshirt-size"
                      value={size}
                      checked={active}
                      onChange={() => {
                        setTshirtSize(size);
                        setTshirtError('');
                      }}
                      className="sr-only"
                    />
                    {size}
                  </label>
                );
              })}
            </div>
            {tshirtError && (
              <p id="tshirt-error" role="alert" className="text-error-text text-sm font-medium mt-2">
                {tshirtError}
              </p>
            )}
          </fieldset>
        )}

        {status && (
          <section aria-labelledby="summary-title" aria-live="polite" className="bg-light-bg border border-light-border rounded-2xl p-5">
            <h2 id="summary-title" className="font-bold text-sm text-navy-900 font-heading mb-1">
              Summary
            </h2>
            <AttendeeTable alumni={status === 'not_attending' ? 0 : 1} family={familyCount} total={total} />
          </section>
        )}

        {submitError && (
          <p role="alert" className="p-4 rounded-xl bg-error-bg border border-error-border text-error-text text-sm">
            {submitError}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <Button type="submit" size="lg" loading={saving}>
            {saving ? 'Saving...' : registration ? 'Save changes' : 'Submit registration'}
          </Button>
          {onCancel && (
            <Button size="lg" variant="outline" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
};

const EventRegistrationPage: React.FC<EventRegistrationPageProps> = ({ userData, sessionEmail, onBack }) => {
  const { event, registration, setRegistration, loading, error, reload } = useAlumniMeet(userData.id);
  const [editing, setEditing] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [isDonationOpen, setIsDonationOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  const renderBody = () => {
    if (loading) {
      return (
        <p role="status" className="flex items-center justify-center gap-3 py-16 text-light-text-secondary text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-accent" aria-hidden="true" />
          Loading event details...
        </p>
      );
    }
    if (error) {
      return (
        <Card>
          <p role="alert" className="mb-4 text-error-text text-sm">
            {error}
          </p>
          <Button onClick={reload}>Try again</Button>
        </Card>
      );
    }
    if (!event) {
      return (
        <Card>
          <p className="text-light-text-secondary">Registration for this event is not available right now.</p>
        </Card>
      );
    }

    let content: React.ReactNode;
    if (registration && !editing) {
      content = (
        <SavedRegistration
          event={event}
          registration={registration}
          justSaved={justSaved}
          onEdit={() => setEditing(true)}
          onBack={onBack}
        />
      );
    } else if (!registration && !isRegistrationOpen(event)) {
      content = (
        <Card>
          <h2 className="text-xl font-bold text-navy-900 font-heading mb-2">Registration is closed</h2>
          <p className="text-light-text-secondary text-sm">
            {event.registration_deadline
              ? `The deadline was ${formatDateTime(event.registration_deadline)}.`
              : 'This event has already taken place.'}
          </p>
        </Card>
      );
    } else {
      content = (
        <RegistrationFormCard
          userData={userData}
          sessionEmail={sessionEmail}
          registration={registration}
          onSaved={(saved) => {
            setRegistration(saved);
            setJustSaved(true);
            setEditing(false);
          }}
          onCancel={registration ? () => setEditing(false) : undefined}
        />
      );
    }

    return (
      <div className="space-y-6">
        <EventHeader event={event} />
        {content}
        {!isEventOver(event) && (
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-navy-900 font-heading mb-1">Support the meet (optional)</h2>
                <p className="text-sm text-light-text-secondary">
                  You can donate any amount by UPI or bank transfer. You do not need to donate to register.
                </p>
              </div>
              <Button
                variant="gold"
                size="lg"
                className="shrink-0"
                onClick={() => setIsDonationOpen(true)}
                icon={<Heart className="w-4 h-4" aria-hidden="true" />}
              >
                Donate
              </Button>
            </div>
          </Card>
        )}
        <DonationPopup event={event} page="registration" open={isDonationOpen} onOpenChange={setIsDonationOpen} />
      </div>
    );
  };

  return (
    <div className="max-w-3xl mx-auto pb-12 text-light-text-primary">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 mb-5 py-2 px-3 -ml-3 rounded-xl text-sm font-semibold text-light-text-secondary hover:text-navy-900 hover:bg-light-surface transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back
      </button>
      {renderBody()}
    </div>
  );
};

export default EventRegistrationPage;
