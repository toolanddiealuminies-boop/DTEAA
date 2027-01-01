import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Calendar, CheckCircle, Heart, Loader2, MapPin } from 'lucide-react';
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
  isConcurrencyConflictError,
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
      {([['Alumni', alumni], ['Family members', family]] as const).map(([label, value]) => (
        <tr key={label} className="border-b border-light-border">
          <th scope="row" className="py-3 font-medium text-light-text-secondary">{label}</th>
          <td className="py-3 text-right font-semibold">{value ?? '–'}</td>
        </tr>
      ))}
      <tr>
        <th scope="row" className="pt-3 font-bold">Total attendees</th>
        <td className="pt-3 text-right text-2xl font-bold text-primary">{total ?? '–'}</td>
      </tr>
    </tbody>
  </table>
);

const EventHeader: React.FC<{ event: AlumniEvent }> = ({ event }) => (
  <div className="rounded-2xl bg-gradient-to-r from-[#003366] to-[#004080] text-white p-6 sm:p-8 shadow-lg">
    <h1 className="text-3xl font-bold mb-4">{event.title}</h1>
    <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:gap-8 font-semibold">
      <p className="flex items-center gap-2">
        <Calendar className="w-5 h-5 text-[#FFC833] shrink-0" aria-hidden="true" />
        {formatEventDate(event.date)}
      </p>
      {event.location && (
        <p className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-[#FFC833] shrink-0" aria-hidden="true" />
          {event.location}
        </p>
      )}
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
    <Card>
      <div className="flex items-start gap-3 mb-6">
        <CheckCircle className="w-7 h-7 text-primary shrink-0" aria-hidden="true" />
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold focus:outline-none">
            {!justSaved ? 'Your registration' : isAttending ? 'Registration successful' : 'Response saved'}
          </h2>
          <p className="text-light-text-secondary mt-1">
            {isAttending
              ? `See you at ${event.location || event.title} on ${formatEventDate(event.date)}.`
              : `Thank you for letting us know. We will miss you at ${event.title}.`}
          </p>
        </div>
      </div>

      <p className="text-sm text-light-text-secondary">Your response</p>
      <p className="font-semibold mb-4">{ATTENDANCE_LABELS[registration.attendance_status]}</p>
      <AttendeeTable
        alumni={isAttending ? 1 : 0}
        family={registration.family_member_count}
        total={registration.total_participants}
      />
      {isAttending && (
        <p className="mt-4">
          <span className="text-light-text-secondary">T-shirt size: </span>
          {registration.tshirt_size ? (
            <span className="font-semibold">{registration.tshirt_size}</span>
          ) : (
            <span className="font-semibold text-error-light">
              Not chosen yet.{isOpen ? ' Select Update response to add it.' : ''}
            </span>
          )}
        </p>
      )}

      <p className="text-sm text-light-text-secondary mt-6">
        Last updated {formatDateTime(registration.updated_at)}.{' '}
        {!isOpen
          ? 'Registration has closed, so this response can no longer be changed.'
          : event.registration_deadline
            ? `You can change your response until ${formatDateTime(event.registration_deadline)}.`
            : 'You can change your response until the event.'}
      </p>
      <div className="flex flex-col sm:flex-row gap-3 mt-6">
        {isOpen && <Button size="lg" onClick={onEdit}>Update response</Button>}
        <Button size="lg" variant="outline" onClick={onBack}>Go back</Button>
      </div>
    </Card>
  );
};

const RegistrationFormCard: React.FC<{
  eventTitle: string;
  userData: UserData;
  sessionEmail?: string;
  registration: AlumniEventRegistration | null;
  onSaved: (registration: AlumniEventRegistration) => void;
  onCancel?: () => void;
  onReload?: () => void;
}> = ({ eventTitle, userData, sessionEmail, registration, onSaved, onCancel, onReload }) => {
  const [status, setStatus] = useState<AttendanceStatus | null>(registration?.attendance_status ?? null);
  const [familyInput, setFamilyInput] = useState(
    registration?.family_member_count ? String(registration.family_member_count) : '',
  );
  const [tshirtSize, setTshirtSize] = useState<TshirtSize | null>(registration?.tshirt_size ?? null);
  const [statusError, setStatusError] = useState('');
  const [familyError, setFamilyError] = useState('');
  const [tshirtError, setTshirtError] = useState('');
  const tshirtRef = useRef<HTMLFieldSetElement>(null);
  const [submitError, setSubmitError] = useState('');
  const [hasConflict, setHasConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false); // Blocks a second submit before re-render.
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
    setHasConflict(false);
    try {
      onSaved(await saveRegistration(
        userData.id,
        userData.alumniId,
        status,
        familyCount,
        isAttending ? tshirtSize : null,
        registration,
      ));
    } catch (err) {
      setSubmitError((err as Error).message);
      setHasConflict(isConcurrencyConflictError(err));
      setSaving(false);
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} noValidate className="space-y-8">
        <section aria-labelledby="alumni-details">
          <h2 id="alumni-details" className="text-xl font-bold mb-4">Your details</h2>
          <dl className="grid sm:grid-cols-3 gap-4">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-light-text-secondary">{label}</dt>
                <dd className="font-semibold break-words">{value || 'Not in your profile'}</dd>
              </div>
            ))}
          </dl>
          {(!name || !email) && (
            <p className="text-sm text-light-text-secondary mt-3">
              You can still register. Please complete your profile from the dashboard so organizers can identify you.
            </p>
          )}
        </section>

        <fieldset disabled={saving} aria-describedby={statusError ? 'attendance-error' : undefined}>
          <legend className="text-xl font-bold mb-4">Will you be attending {eventTitle}?</legend>
          <div className="space-y-3">
            {(Object.keys(ATTENDANCE_LABELS) as AttendanceStatus[]).map(option => (
              <label
                key={option}
                className={`flex items-center gap-3 p-4 rounded-lg border-2 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 ${
                  status === option ? 'border-primary bg-primary/5' : 'border-light-border hover:border-primary/50'
                }`}
              >
                <input
                  type="radio"
                  name="attendance"
                  value={option}
                  checked={status === option}
                  onChange={() => selectStatus(option)}
                  className="w-5 h-5 accent-[#0A8754] shrink-0"
                />
                <span className="font-medium">{ATTENDANCE_LABELS[option]}</span>
              </label>
            ))}
          </div>
          {statusError && (
            <p id="attendance-error" role="alert" className="text-error-light text-sm mt-2">{statusError}</p>
          )}
        </fieldset>

        {withFamily && (
          <div>
            <label htmlFor="family-count" className="block font-bold mb-1">
              Number of accompanying family members
            </label>
            <p id="family-hint" className="text-sm text-light-text-secondary mb-2">Do not count yourself.</p>
            <input
              ref={familyRef}
              id="family-count"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={familyInput}
              disabled={saving}
              onChange={e => {
                setFamilyInput(e.target.value);
                setFamilyError('');
              }}
              onBlur={() => {
                if (familyInput && familyCount === null) setFamilyError(FAMILY_COUNT_ERROR);
              }}
              aria-invalid={!!familyError}
              aria-describedby={familyError ? 'family-hint family-error' : 'family-hint'}
              className="w-28 px-4 py-3 text-lg font-semibold bg-white border border-gray-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {familyError && (
              <p id="family-error" role="alert" className="text-error-light text-sm mt-2">{familyError}</p>
            )}
          </div>
        )}

        {isAttending && (
          <fieldset
            ref={tshirtRef}
            disabled={saving}
            aria-describedby={tshirtError ? 'tshirt-hint tshirt-error' : 'tshirt-hint'}
          >
            <legend className="font-bold mb-1">Your T-shirt size</legend>
            <p id="tshirt-hint" className="text-sm text-light-text-secondary mb-3">
              Each attending alumnus gets one {eventTitle} T-shirt.
            </p>
            <div className="flex flex-wrap gap-3">
              {TSHIRT_SIZES.map(size => (
                <label
                  key={size}
                  className={`flex items-center justify-center min-w-[4rem] px-4 py-3 rounded-lg border-2 cursor-pointer font-semibold transition-colors focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 ${
                    tshirtSize === size ? 'border-primary bg-primary/5 text-primary' : 'border-light-border hover:border-primary/50'
                  }`}
                >
                  <input
                    type="radio"
                    name="tshirt-size"
                    value={size}
                    checked={tshirtSize === size}
                    onChange={() => {
                      setTshirtSize(size);
                      setTshirtError('');
                    }}
                    className="sr-only"
                  />
                  {size}
                </label>
              ))}
            </div>
            {tshirtError && (
              <p id="tshirt-error" role="alert" className="text-error-light text-sm mt-2">{tshirtError}</p>
            )}
          </fieldset>
        )}

        {status && (
          <section aria-labelledby="summary-title" aria-live="polite" className="bg-gray-50 rounded-lg p-5">
            <h2 id="summary-title" className="font-bold mb-1">Summary</h2>
            <AttendeeTable alumni={status === 'not_attending' ? 0 : 1} family={familyCount} total={total} />
          </section>
        )}

        {submitError && (
          <div role="alert" className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-800 space-y-3">
            <p>{submitError}</p>
            {hasConflict && onReload && (
              <Button type="button" variant="outline" size="sm" onClick={onReload}>
                Reload latest details
              </Button>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            type="submit"
            size="lg"
            disabled={saving}
            icon={saving ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : undefined}
          >
            {saving ? 'Saving...' : registration ? 'Save changes' : 'Submit registration'}
          </Button>
          {onCancel && <Button size="lg" variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>}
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
        <p role="status" className="flex items-center justify-center gap-3 py-16 text-light-text-secondary">
          <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden="true" />
          Loading event details...
        </p>
      );
    }
    if (error) {
      return (
        <Card>
          <p role="alert" className="mb-4">{error}</p>
          <Button onClick={reload}>Try again</Button>
        </Card>
      );
    }
    if (!event) {
      return <Card><p>Registration for this event is not available right now.</p></Card>;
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
          <h2 className="text-xl font-bold mb-2">Registration is closed</h2>
          <p className="text-light-text-secondary">
            {event.registration_deadline
              ? `The deadline was ${formatDateTime(event.registration_deadline)}.`
              : 'This event has already taken place.'}
          </p>
        </Card>
      );
    } else {
      content = (
        <RegistrationFormCard
          eventTitle={event.title}
          userData={userData}
          sessionEmail={sessionEmail}
          registration={registration}
          onSaved={saved => {
            setRegistration(saved);
            setJustSaved(true);
            setEditing(false);
          }}
          onCancel={registration ? () => setEditing(false) : undefined}
          onReload={() => {
            setEditing(false);
            reload();
          }}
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
                <h2 className="text-xl font-bold mb-1">Support the meet (optional)</h2>
                <p className="text-light-text-secondary">
                  You can donate any amount by UPI or bank transfer. You do not need to donate to register.
                </p>
              </div>
              <Button
                variant="outline"
                size="lg"
                className="shrink-0"
                onClick={() => setIsDonationOpen(true)}
                icon={<Heart className="w-5 h-5" aria-hidden="true" />}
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
    <div className="max-w-3xl mx-auto pb-16 text-light-text-primary">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 mb-4 py-2 font-medium text-light-text-secondary hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Back
      </button>
      {renderBody()}
    </div>
  );
};

export default EventRegistrationPage;
