import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { UserData } from '../../types';
import { Badge, Button } from '../ui';
import {
  fetchAllRegistrations,
  fetchAlumniMeet,
  formatDateTime,
  formatEventDate,
  getAttendanceStats,
  TSHIRT_SIZES,
  updateAlumniMeet,
  type AlumniEvent,
  type AlumniEventRegistration,
  type AttendanceStatus,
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

/** Stops spreadsheet apps from running member-entered text as a formula. */
const toSafeCell = (value: string): string => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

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

/** ALUMNI MEET 2027 tab of the admin dashboard. Access is enforced by RLS. */
const AlumniMeetAdmin: React.FC<AlumniMeetAdminProps> = ({ users }) => {
  const [event, setEvent] = useState<AlumniEvent | null>(null);
  const [registrations, setRegistrations] = useState<AlumniEventRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [loadedEvent, loadedRegistrations] = await Promise.all([
        fetchAlumniMeet(),
        fetchAllRegistrations(),
      ]);
      setEvent(loadedEvent);
      setRegistrations(loadedRegistrations);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => getAttendanceStats(registrations), [registrations]);

  const rows = useMemo(() => {
    const usersById = new Map<string, UserData>(users.map(user => [user.id, user] as const));
    return registrations.map(registration => {
      const user = usersById.get(registration.user_id);
      return {
        registration,
        name: user ? `${user.personal.firstName} ${user.personal.lastName}`.trim() : '',
        email: user?.personal.email || '',
        mobile: user?.contact.mobile || '',
      };
    });
  }, [registrations, users]);

  const exportCsv = () => {
    const sheet = XLSX.utils.json_to_sheet(rows.map(({ registration, name, email, mobile }) => ({
      'Alumni ID': toSafeCell(registration.alumni_id),
      'Name': toSafeCell(name),
      'Email': toSafeCell(email),
      'Mobile': toSafeCell(mobile),
      'Attendance': SHORT_LABELS[registration.attendance_status],
      'Family Members': registration.family_member_count,
      'Total Attendees': registration.total_participants,
      'T-shirt Size': registration.attendance_status === 'not_attending' ? '' : registration.tshirt_size || 'Not chosen',
      'Registered At': formatDateTime(registration.created_at),
      'Updated At': formatDateTime(registration.updated_at),
    })));
    // The byte order mark lets Excel read Tamil and other non-ASCII names.
    const blob = new Blob(['﻿', XLSX.utils.sheet_to_csv(sheet)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Alumni_Meet_2027_Registrations.csv';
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
  if (!event) return <p className="py-8">The ALUMNI MEET 2027 event record was not found or is inactive.</p>;

  const summary: [string, number][] = [
    ['Total responses', stats.responses],
    ['Attending alumni', stats.attending],
    ['Not attending', stats.notAttending],
    ['Attending without family', stats.withoutFamily],
    ['Attending with family', stats.withFamily],
    ['Family members', stats.familyMembers],
  ];

  return (
    <div className="space-y-6 text-light-text-primary">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-xl font-bold">{event.title}</h3>
          <p className="text-gray-600">{formatEventDate(event.date)}, {event.location}</p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={load}>Refresh</Button>
          <Button onClick={exportCsv} disabled={rows.length === 0} icon={<Download size={16} />}>Export CSV</Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[17rem_1fr] gap-4">
        <div className="bg-gradient-to-br from-navy-900 to-navy-950 text-white rounded-2xl p-6 border border-navy-700/70 shadow-navy">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold-light">Total expected attendees</p>
          <p className="text-5xl font-extrabold font-heading my-2 tabular-nums text-white">{stats.expectedAttendees}</p>
          <p className="text-xs text-slate-300">Attending alumni + family members</p>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-3 bg-white border border-light-border rounded-2xl p-3 shadow-card">
          {summary.map(([label, value]) => (
            <div key={label} className="p-3">
              <dt className="text-xs font-medium text-light-text-muted">{label}</dt>
              <dd className="text-2xl font-extrabold text-navy-900 tabular-nums mt-0.5">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <EventSettings event={event} onSaved={setEvent} />

      <section aria-labelledby="tshirt-summary" className="bg-white border border-light-border rounded-2xl p-5 shadow-card">
        <h4 id="tshirt-summary" className="font-bold text-navy-900 font-heading">T-shirt sizes</h4>
        <p className="text-xs text-light-text-muted mb-3">One T-shirt per attending alumnus.</p>
        <dl className="grid grid-cols-3 sm:grid-cols-7 gap-2.5">
          {TSHIRT_SIZES.map(size => (
            <div key={size} className="bg-light-bg border border-light-border rounded-xl p-3 text-center">
              <dt className="text-xs font-bold text-light-text-muted">{size}</dt>
              <dd className="text-2xl font-extrabold text-navy-900 tabular-nums mt-0.5">{stats.tshirtSizes[size]}</dd>
            </div>
          ))}
          <div className="bg-warning-bg border border-warning-border rounded-xl p-3 text-center">
            <dt className="text-xs font-bold text-warning-text">Not chosen</dt>
            <dd className="text-2xl font-extrabold text-warning-text tabular-nums mt-0.5">{stats.tshirtMissing}</dd>
          </div>
        </dl>
      </section>

      <div className="overflow-x-auto rounded-2xl border border-light-border bg-white shadow-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-light-bg text-light-text-muted text-xs uppercase tracking-wider">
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
            {rows.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-8 text-center text-gray-600">No responses yet.</td></tr>
            )}
            {rows.map(({ registration, name, email, mobile }) => (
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
    </div>
  );
};

export default AlumniMeetAdmin;
