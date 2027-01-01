import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { UserData } from '../../types';
import { Badge, Button } from '../ui';
import {
  fetchAllRegistrations,
  fetchAllWhatsAppRegistrations,
  fetchAlumniMeet,
  formatDateTime,
  formatEventDate,
  getCombinedAttendanceStats,
  toSafeCell,
  TSHIRT_SIZES,
  updateAlumniMeet,
  type AlumniEvent,
  type AlumniEventRegistration,
  type AttendanceStatus,
  type WhatsAppEventRegistration,
} from '../../lib/alumniMeet';

interface AlumniMeetAdminProps {
  users: UserData[];
}

const SHORT_LABELS: Record<AttendanceStatus, string> = {
  attending_without_family: 'Attending without family',
  attending_with_family: 'Attending with family',
  not_attending: 'Not attending',
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Converts a timestamp to a datetime-local value in IST, and back. */
const toIstInput = (timestamp: string | null): string =>
  timestamp ? new Date(new Date(timestamp).getTime() + IST_OFFSET_MS).toISOString().slice(0, 16) : '';
const fromIstInput = (value: string): string | null =>
  value ? new Date(`${value}:00+05:30`).toISOString() : null;

const EventSettings: React.FC<{ event: AlumniEvent; onSaved: (event: AlumniEvent) => void }> = ({
  event,
  onSaved,
}) => {
  const [description, setDescription] = useState(event.description || '');
  const [deadline, setDeadline] = useState(toIstInput(event.registration_deadline));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      onSaved(await updateAlumniMeet({
        description: description.trim() || null,
        registration_deadline: fromIstInput(deadline),
      }));
      setMessage('Event settings saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const fieldClass =
    'w-full px-3 py-2 bg-white border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <form onSubmit={handleSubmit} className="border border-gray-200 rounded-xl p-5 space-y-4">
      <h4 className="font-bold">Event settings</h4>
      <div>
        <label htmlFor="event-description" className="block text-sm font-medium mb-1">Description</label>
        <textarea
          id="event-description"
          rows={3}
          value={description}
          onChange={e => setDescription(e.target.value)}
          className={fieldClass}
        />
      </div>
      <div className="max-w-xs">
        <label htmlFor="event-deadline" className="block text-sm font-medium mb-1">
          Registration deadline (IST)
        </label>
        <input
          id="event-deadline"
          type="datetime-local"
          value={deadline}
          onChange={e => setDeadline(e.target.value)}
          aria-describedby="event-deadline-hint"
          className={fieldClass}
        />
        <p id="event-deadline-hint" className="text-sm text-gray-600 mt-1">
          If empty, responses stay open until the end of the event day.
        </p>
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save settings'}</Button>
        {message && <p role="status" className="text-sm text-green-700">{message}</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </form>
  );
};

/** Grand Trio Festival & ALUMNI MEET 2027 tab of the admin dashboard. Access is enforced by RLS. */
const AlumniMeetAdmin: React.FC<AlumniMeetAdminProps> = ({ users }) => {
  const [event, setEvent] = useState<AlumniEvent | null>(null);
  const [registrations, setRegistrations] = useState<AlumniEventRegistration[]>([]);
  const [whatsappRegistrations, setWhatsappRegistrations] = useState<WhatsAppEventRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [whatsappError, setWhatsappError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setWhatsappError('');
    try {
      let waErrMsg = '';
      const whatsappPromise = fetchAllWhatsAppRegistrations().catch((err: unknown) => {
        waErrMsg = err instanceof Error
          ? err.message
          : 'Could not load WhatsApp registrations.';
        return [] as WhatsAppEventRegistration[];
      });

      const [loadedEvent, loadedRegistrations, loadedWhatsapp] = await Promise.all([
        fetchAlumniMeet(),
        fetchAllRegistrations(),
        whatsappPromise,
      ]);
      setEvent(loadedEvent);
      setRegistrations(loadedRegistrations);
      setWhatsappRegistrations(loadedWhatsapp);
      setWhatsappError(waErrMsg);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const combinedStats = useMemo(
    () => getCombinedAttendanceStats(registrations, whatsappRegistrations),
    [registrations, whatsappRegistrations],
  );

  const webRows = useMemo(() => {
    const usersById = new Map<string, UserData>(users.map(user => [user.id, user] as const));
    return registrations.map(registration => {
      const user = usersById.get(registration.user_id);
      return {
        registration,
        name: user ? `${user.personal.firstName} ${user.personal.lastName}`.trim() : '',
        department: user?.personal.specialization || user?.personal.highestQualification || '',
        passOutYear: user?.personal.passOutYear || '',
        email: user?.personal.email || '',
        mobile: user?.contact.mobile || '',
      };
    });
  }, [registrations, users]);

  const exportCsv = () => {
    const webCsvRows = webRows.map(({ registration, name, department, passOutYear, email, mobile }) => ({
      'Source': 'Website',
      'Registration Code': '',
      'Registrant Type': 'Alumni',
      'Alumni ID': toSafeCell(registration.alumni_id),
      'Name': toSafeCell(name),
      'Department': toSafeCell(department),
      'Pass-out Year': toSafeCell(passOutYear),
      'Email': toSafeCell(email),
      'Mobile / WhatsApp': toSafeCell(mobile),
      'Attendance': SHORT_LABELS[registration.attendance_status],
      'Family Members': registration.family_member_count,
      'Total Attendees': registration.total_participants,
      'T-shirt Size': registration.attendance_status === 'not_attending' ? '' : registration.tshirt_size || 'Not chosen',
      'Duplicate Across Channels': 'No',
      'Registered At': formatDateTime(registration.created_at),
      'Updated At': formatDateTime(registration.updated_at),
    }));

    const whatsappCsvRows = combinedStats.whatsappWithOverlap.map(reg => ({
      'Source': 'WhatsApp',
      'Registration Code': toSafeCell(reg.registration_code),
      'Registrant Type': reg.registrant_type === 'matched_alumni' ? 'Matched Alumni' : 'Non-Alumni',
      'Alumni ID': toSafeCell(reg.matched_alumni_id || ''),
      'Name': toSafeCell(reg.full_name),
      'Department': toSafeCell(reg.department),
      'Pass-out Year': toSafeCell(reg.pass_out_year),
      'Email': '',
      'Mobile / WhatsApp': toSafeCell(reg.phone_e164),
      'Attendance': SHORT_LABELS[reg.attendance_status],
      'Family Members': reg.family_member_count,
      'Total Attendees': reg.total_participants,
      'T-shirt Size': reg.tshirt_size,
      'Duplicate Across Channels': reg.overlapsWebRegistration ? 'Yes (excluded from combined totals)' : 'No',
      'Registered At': formatDateTime(reg.created_at),
      'Updated At': formatDateTime(reg.updated_at),
    }));

    const sheet = XLSX.utils.json_to_sheet([...webCsvRows, ...whatsappCsvRows]);
    // The byte order mark lets Excel read Tamil and other non-ASCII names.
    const blob = new Blob(['\uFEFF', XLSX.utils.sheet_to_csv(sheet)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Grand_Trio_Festival_Alumni_Meet_2027_Registrations.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <p role="status" className="py-12 text-center text-gray-600">Loading registrations...</p>;
  if (error) {
    return (
      <div className="py-8 space-y-4">
        <p role="alert" className="text-red-700">{error}</p>
        <Button onClick={load}>Try again</Button>
      </div>
    );
  }
  if (!event) return <p className="py-8">The Grand Trio Festival & ALUMNI MEET 2027 event record was not found or is inactive.</p>;

  const { web, whatsapp, combined, duplicateOverlapCount, whatsappWithOverlap } = combinedStats;

  const summary: [string, number][] = [
    ['Combined registrations', combined.registrations],
    ['Attending registrants', combined.attendingRegistrants],
    ['Not attending (web)', combined.notAttending],
    ['Attending without family', combined.withoutFamily],
    ['Attending with family', combined.withFamily],
    ['Family members', combined.familyMembers],
  ];

  const totalRowCount = webRows.length + whatsappWithOverlap.length;

  return (
    <div className="space-y-6 text-light-text-primary">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-xl font-bold">{event.title}</h3>
          <p className="text-gray-600">{formatEventDate(event.date)}, {event.location}</p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={load}>Refresh</Button>
          <Button onClick={exportCsv} disabled={totalRowCount === 0} icon={<Download size={16} />}>Export CSV</Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[18rem_1fr] gap-4">
        <div className="bg-primary text-white rounded-xl p-5">
          <p className="font-medium">Combined expected attendees</p>
          <p className="text-5xl font-bold my-2">{combined.expectedAttendees}</p>
          <p className="text-sm text-white/90">
            Website: {web.expectedAttendees} | WhatsApp: {whatsapp.expectedAttendees}
          </p>
          {duplicateOverlapCount > 0 && (
            <p className="text-xs text-amber-100 mt-1">
              Deduplicated ({duplicateOverlapCount} overlap excluded)
            </p>
          )}
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-3 border border-gray-200 rounded-xl p-2">
          {summary.map(([label, value]) => (
            <div key={label} className="p-3">
              <dt className="text-sm text-gray-600">{label}</dt>
              <dd className="text-2xl font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {duplicateOverlapCount > 0 && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {duplicateOverlapCount} WhatsApp {duplicateOverlapCount === 1 ? 'registration matches' : 'registrations match'} an
          attending website registration and {duplicateOverlapCount === 1 ? 'is' : 'are'} excluded from the combined
          attendance and T-shirt totals to prevent double-counting.
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="border border-gray-200 rounded-xl p-4">
          <h4 className="font-bold mb-2">Website breakdown</h4>
          <p className="text-sm text-gray-700">
            Responses: <strong>{web.responses}</strong> · Attending: <strong>{web.attending}</strong> ·
            Family: <strong>{web.familyMembers}</strong> · Expected attendees: <strong>{web.expectedAttendees}</strong>
          </p>
        </div>
        <div className="border border-gray-200 rounded-xl p-4">
          <h4 className="font-bold mb-2">WhatsApp breakdown</h4>
          <p className="text-sm text-gray-700">
            Total: <strong>{whatsapp.total}</strong> (Matched Alumni: <strong>{whatsapp.matchedAlumni}</strong>,
            Non-Alumni: <strong>{whatsapp.nonAlumni}</strong>) · Family: <strong>{whatsapp.familyMembers}</strong> ·
            Expected attendees: <strong>{whatsapp.expectedAttendees}</strong>
          </p>
        </div>
      </div>

      <EventSettings event={event} onSaved={setEvent} />

      <section aria-labelledby="tshirt-summary" className="border border-gray-200 rounded-xl p-5">
        <h4 id="tshirt-summary" className="font-bold">Combined T-shirt sizes (deduplicated)</h4>
        <p className="text-sm text-gray-600 mb-3">One T-shirt per attending registrant across Website and WhatsApp.</p>
        <dl className="grid grid-cols-3 sm:grid-cols-7 gap-2">
          {TSHIRT_SIZES.map(size => (
            <div key={size} className="bg-gray-50 rounded-lg p-3 text-center">
              <dt className="text-sm text-gray-600">{size}</dt>
              <dd className="text-2xl font-bold">{combined.tshirtSizes[size]}</dd>
              <dd className="text-xs text-gray-500">
                W:{web.tshirtSizes[size]} / WA:{whatsapp.tshirtSizes[size]}
              </dd>
            </div>
          ))}
          <div className="bg-amber-50 rounded-lg p-3 text-center">
            <dt className="text-sm text-amber-800">Not chosen</dt>
            <dd className="text-2xl font-bold text-amber-900">{combined.tshirtMissing}</dd>
            <dd className="text-xs text-amber-700">Web only</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="web-registrations-heading" className="space-y-3">
        <h4 id="web-registrations-heading" className="text-lg font-bold">
          Website Registrations ({webRows.length})
        </h4>
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th scope="col" className="px-5 py-3">Alumni</th>
                <th scope="col" className="px-5 py-3">Contact</th>
                <th scope="col" className="px-5 py-3">Attendance</th>
                <th scope="col" className="px-5 py-3 text-right">Family</th>
                <th scope="col" className="px-5 py-3 text-right">Total</th>
                <th scope="col" className="px-5 py-3">T-shirt</th>
                <th scope="col" className="px-5 py-3">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {webRows.length === 0 && (
                <tr><td colSpan={7} className="px-5 py-8 text-center text-gray-600">No website responses yet.</td></tr>
              )}
              {webRows.map(({ registration, name, email, mobile }) => (
                <tr key={registration.id}>
                  <td className="px-5 py-3">
                    <div className="font-semibold">{name || 'Name not available'}</div>
                    <div className="text-gray-600">{registration.alumni_id}</div>
                  </td>
                  <td className="px-5 py-3">
                    <div>{mobile}</div>
                    <div className="text-gray-600">{email}</div>
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    <Badge variant={registration.attendance_status === 'not_attending' ? 'default' : 'success'}>
                      {SHORT_LABELS[registration.attendance_status]}
                    </Badge>
                  </td>
                  <td className="px-5 py-3 text-right">{registration.family_member_count}</td>
                  <td className="px-5 py-3 text-right font-semibold">{registration.total_participants}</td>
                  <td className="px-5 py-3 font-semibold">
                    {registration.attendance_status === 'not_attending'
                      ? '–'
                      : registration.tshirt_size || <span className="text-amber-700 font-normal">Not chosen</span>}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">{formatDateTime(registration.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="whatsapp-registrations-heading" className="space-y-3">
        <h4 id="whatsapp-registrations-heading" className="text-lg font-bold">
          WhatsApp Registrations ({whatsappWithOverlap.length})
        </h4>
        {whatsappError && (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Could not load WhatsApp registrations right now ({whatsappError}). Website registrations and event settings remain available.
          </div>
        )}
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th scope="col" className="px-5 py-3">Registrant</th>
                <th scope="col" className="px-5 py-3">Dept / Batch</th>
                <th scope="col" className="px-5 py-3">WhatsApp</th>
                <th scope="col" className="px-5 py-3">Attendance</th>
                <th scope="col" className="px-5 py-3 text-right">Family</th>
                <th scope="col" className="px-5 py-3 text-right">Total</th>
                <th scope="col" className="px-5 py-3">T-shirt</th>
                <th scope="col" className="px-5 py-3">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {whatsappWithOverlap.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-8 text-center text-gray-600">No WhatsApp registrations yet.</td></tr>
              )}
              {whatsappWithOverlap.map(reg => (
                <tr key={reg.id}>
                  <td className="px-5 py-3">
                    <div className="font-semibold">{reg.full_name}</div>
                    <div className="text-xs text-gray-600 font-mono">{reg.registration_code}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <Badge variant={reg.registrant_type === 'matched_alumni' ? 'success' : 'default'}>
                        {reg.registrant_type === 'matched_alumni'
                          ? `Matched Alumni${reg.matched_alumni_id ? ` (${reg.matched_alumni_id})` : ''}`
                          : 'Non-Alumni'}
                      </Badge>
                      {reg.overlapsWebRegistration && (
                        <Badge variant="warning">Also registered on Website</Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <div>{reg.department}</div>
                    <div className="text-gray-600">{reg.pass_out_year}</div>
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap font-mono text-xs">{reg.phone_e164}</td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    <Badge variant="success">{SHORT_LABELS[reg.attendance_status]}</Badge>
                  </td>
                  <td className="px-5 py-3 text-right">{reg.family_member_count}</td>
                  <td className="px-5 py-3 text-right font-semibold">{reg.total_participants}</td>
                  <td className="px-5 py-3 font-semibold">{reg.tshirt_size}</td>
                  <td className="px-5 py-3 whitespace-nowrap">{formatDateTime(reg.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default AlumniMeetAdmin;
