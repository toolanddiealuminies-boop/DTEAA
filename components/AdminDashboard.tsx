// src/components/AdminDashboard.tsx
import React, { useEffect, useMemo, useState } from 'react';
import type { UserData } from '../types';
import { supabase } from '../lib/supabaseClient';
import * as XLSX from 'xlsx';
import { Download, Users, Ticket, UserCheck, Utensils, Heart, FileText, Eye, Settings, CalendarCheck } from 'lucide-react';
import InvoiceModal from './dashboard/InvoiceModal';
import AdminEventManager from './dashboard/AdminEventManager';
import AlumniMeetAdmin from './events/AlumniMeetAdmin';
import { getContributionEventTitle, isDonation, openReceipt } from '../lib/donations';

interface Props {
  users: UserData[];
  onVerify: (userId: string) => Promise<void>;
  onReject: (userId: string, comments: string) => Promise<void>;
}

/**
 * AdminDashboard with search & filter and client-side debounce
 */
const AdminDashboard: React.FC<Props> = ({ users = [], onVerify, onReject }) => {
  const [selected, setSelected] = useState<UserData | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectUserId, setRejectUserId] = useState<string | null>(null);
  const [rejectionComments, setRejectionComments] = useState('');

  // Event Dashboard State
  const [activeView, setActiveView] = useState<'verifications' | 'events' | 'sponsorships' | 'invoices' | 'manage-events' | 'alumni-meet-2027'>('verifications');
  const [eventRegistrations, setEventRegistrations] = useState<any[]>([]);
  const [sponsorships, setSponsorships] = useState<any[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  // Invoices State
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [viewInvoice, setViewInvoice] = useState<any | null>(null);

  const fetchInvoices = async () => {
    setLoadingInvoices(true);
    try {
      // 1. Fetch User Vouchers (Invoices)
      const { data: voucherData, error: voucherError } = await supabase
        .from('e_vouchers')
        .select('*')
        .order('created_at', { ascending: false });

      if (voucherError) throw voucherError;

      // 2. Fetch Guest Sponsorships (Approved ones serve as invoices)
      const { data: guestData, error: guestError } = await supabase
        .from('guest_sponsorships')
        .select('*')
        .eq('status', 'approved')
        .order('created_at', { ascending: false });

      if (guestError) throw guestError;

      // 3. Enrich User Invoices
      const enrichedVouchers = voucherData.map(voucher => {
        const user = users.find(u => u.id === voucher.user_id);
        return {
          id: voucher.id,
          date: voucher.created_at,
          invoiceNo: voucher.code,
          payerName: user ? `${user.personal.firstName} ${user.personal.lastName}` : 'Unknown User',
          payerType: 'Alumni',
          alumniId: user?.alumniId || 'N/A',
          amount: voucher.amount,
          eventId: voucher.event_id,
          description: voucher.type === 'registration' ? 'Alumni Meet Registration' : isDonation(voucher.event_id) ? 'Alumni Meet 2027 Donation' : 'Event Sponsorship',
          category: voucher.type,
          status: 'Paid',
          source: 'System'
        };
      });

      // 4. Enrich Guest Invoices
      const enrichedGuests = guestData.map(guest => ({
        id: guest.id,
        date: guest.created_at,
        invoiceNo: `INV-GST-${guest.created_at.substring(0, 10).replace(/-/g, '')}-${guest.id.substring(0, 4).toUpperCase()}`,
        payerName: guest.full_name,
        payerType: 'Guest',
        alumniId: 'N/A',
        amount: guest.amount,
        eventId: guest.event_id,
        description: isDonation(guest.event_id) ? 'Alumni Meet 2027 Donation' : 'Guest Sponsorship',
        category: 'sponsorship',
        status: 'Paid',
        source: 'Guest'
      }));

      // 5. Combine and Sort
      const allInvoices = [...enrichedVouchers, ...enrichedGuests].sort((a, b) =>
        new Date(b.date).getTime() - new Date(a.date).getTime()
      );

      setInvoices(allInvoices);
    } catch (err) {
      console.error('Error fetching invoices:', err);
      alert('Failed to load invoices.');
    } finally {
      setLoadingInvoices(false);
    }
  };

  useEffect(() => {
    if (activeView === 'invoices') fetchInvoices();
  }, [activeView]);

  const exportInvoicesToExcel = () => {
    const dataToExport = invoices.map(inv => ({
      'Date': new Date(inv.date).toLocaleDateString(),
      'Invoice No': inv.invoiceNo,
      'Payer Name': inv.payerName,
      'Payer Type': inv.payerType,
      'Alumni ID': inv.alumniId,
      'Description': inv.description,
      'Amount': inv.amount,
      'Status': inv.status
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Tax_Invoices_Ledger");
    XLSX.writeFile(wb, "Tax_Invoices_Ledger.xlsx");
  };

  // ... (existing code)

  const fetchSponsorships = async () => {
    setLoadingEvents(true);
    try {
      // 1. Fetch Alumni sponsorships
      const { data: alumniData, error: alumniError } = await supabase
        .from('event_sponsorships')
        .select('*')
        .order('created_at', { ascending: false });

      if (alumniError) throw alumniError;

      // 2. Fetch Guest sponsorships
      const { data: guestData, error: guestError } = await supabase
        .from('guest_sponsorships')
        .select('*')
        .order('created_at', { ascending: false });

      if (guestError) throw guestError;

      // 3. Process Alumni Data (Fetch User Details)
      let enrichedAlumni: any[] = [];
      if (alumniData && alumniData.length > 0) {
        const userIds = [...new Set(alumniData.map(s => s.user_id))];

        const [personalRes, profileRes, contactRes] = await Promise.all([
          supabase.from('personal_details').select('user_id, first_name, last_name, email').in('user_id', userIds),
          supabase.from('profiles').select('id, alumni_id').in('id', userIds),
          supabase.from('contact_details').select('user_id, mobile').in('user_id', userIds)
        ]);

        const personalMap = new Map((personalRes.data || []).map(p => [p.user_id, p]));
        const profileMap = new Map((profileRes.data || []).map(p => [p.id, p]));
        const contactMap = new Map((contactRes.data || []).map(c => [c.user_id, c]));

        enrichedAlumni = alumniData.map(sponsor => {
          const personal = personalMap.get(sponsor.user_id);
          const profile = profileMap.get(sponsor.user_id);
          const contact = contactMap.get(sponsor.user_id);

          return {
            ...sponsor,
            type: 'Alumni',
            firstName: personal?.first_name || 'Unknown',
            lastName: personal?.last_name || 'User',
            email: personal?.email || 'N/A',
            mobile: contact?.mobile || 'N/A',
            alumniId: sponsor.alumni_id || profile?.alumni_id || 'Pending',
            organization: 'N/A'
          };
        });
      }

      // 4. Process Guest Data
      const enrichedGuests = (guestData || []).map(guest => ({
        ...guest,
        type: 'Guest',
        firstName: guest.full_name, // Guest table has full_name
        lastName: '(Guest)',
        mobile: guest.phone,
        alumniId: 'N/A',
        user_id: null, // Guests have no user_id
        event_id: guest.event_id || 'alumni-meet-2026'
      }));

      // 5. Merge & Sort
      const combined = [...enrichedAlumni, ...enrichedGuests].sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      setSponsorships(combined);
    } catch (err) {
      console.error('Critical Error in fetchSponsorships:', err);
      alert('Failed to load sponsorships.');
    } finally {
      setLoadingEvents(false);
    }
  };

  const handleSponsorAction = async (id: string, action: 'approved' | 'rejected') => {
    try {
      const sponsor = sponsorships.find(s => s.id === id);
      if (!sponsor) return;

      const table = sponsor.type === 'Guest' ? 'guest_sponsorships' : 'event_sponsorships';

      // 1. Update Status
      // Only a pending row can change, so a repeated click cannot issue a second invoice.
      const { data: updated, error } = await supabase
        .from(table)
        .update({ status: action })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id');

      if (error) throw error;
      if (!updated?.length) {
        fetchSponsorships();
        return;
      }

      // 2. If Approved, Generate E-Voucher (Only for Alumni currently as Guests don't have user_id for vouchers table)
      // Future: Could adapt vouchers table for guests, but for now we skip or simple log.
      if (action === 'approved' && sponsor.type === 'Alumni') {
        await generateVoucher(sponsor.user_id, sponsor.event_id || 'alumni-meet-2026', 'sponsorship', sponsor.amount);
      }

      fetchSponsorships(); // Refresh list
    } catch (err) {
      console.error('Error updating status:', err);
      alert('Failed to update status');
    }
  };

  // Helper to generate Invoice / Receipt
  const generateVoucher = async (userId: string, eventId: string, type: 'registration' | 'sponsorship', amount: number) => {
    try {
      const year = new Date().getFullYear();
      const code = `INV-${year}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      const { error } = await supabase
        .from('e_vouchers')
        .insert({
          user_id: userId,
          event_id: eventId,
          type,
          code,
          amount
        });

      if (error) throw error;
      console.log('Invoice generated:', code);
    } catch (err) {
      console.error('Error generating invoice:', err);
    }
  };

  const generateMissingInvoices = async () => {
    if (!confirm('This will generate invoices for ALL approved registrations and sponsorships that do not have one yet. Continue?')) return;

    setLoadingEvents(true);
    let count = 0;
    try {
      // 1. Get all approved regs & sponsorships
      const { data: regs } = await supabase.from('event_registrations').select('*').eq('status', 'approved');
      const { data: spons } = await supabase.from('event_sponsorships').select('*').eq('status', 'approved');

      // 2. Get existing vouchers
      const { data: vouchers } = await supabase.from('e_vouchers').select('user_id, type, event_id');
      const updatedVouchers = vouchers || [];

      // 3. Check & Generate
      // For Registrations
      if (regs) {
        for (const r of regs) {
          const exists = updatedVouchers.some(v => v.user_id === r.user_id && v.type === 'registration');
          if (!exists) {
            await generateVoucher(r.user_id, 'alumni-meet-2026', 'registration', r.amount_paid || 300);
            count++;
          }
        }
      }

      // For Sponsorships
      if (spons) {
        for (const s of spons) {
          const exists = updatedVouchers.some(v => v.user_id === s.user_id && v.type === 'sponsorship' && v.event_id === s.event_id);
          if (!exists) {
            await generateVoucher(s.user_id, s.event_id || 'alumni-meet-2026', 'sponsorship', s.amount);
            count++;
          }
        }
      }

      alert(`Successfully generated ${count} missing invoices.`);
    } catch (err) {
      console.error("Backfill error", err);
      alert("Error generating invoices");
    } finally {
      setLoadingEvents(false);
    }
  };

  useEffect(() => {
    if (activeView === 'events') fetchEventRegistrations();
    if (activeView === 'sponsorships') fetchSponsorships();
  }, [activeView]);

  // Render Functions
  // ... (existing render functions)

  const renderSponsorshipsTable = () => (
    <div className="bg-white dark:bg-dark-card rounded-lg shadow overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50 dark:bg-gray-900/50">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Donations and Sponsorships</h3>
        <div className="flex items-center gap-3">
          <button onClick={exportSponsorshipsToExcel} className="flex items-center gap-2 px-3 py-1.5 bg-green-600 text-white text-sm font-medium rounded hover:bg-green-700 transition">
            <Download size={14} />
            Export to Excel
          </button>
          <button onClick={fetchSponsorships} className="text-primary hover:underline text-sm font-medium">Refresh</button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
          <thead className="bg-gray-50 dark:bg-gray-900/50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Date</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Type</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Donor Details</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Event</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Amount</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Receipt</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-dark-card divide-y divide-gray-200 dark:divide-gray-800">
            {sponsorships.map((sponsor) => (
              <tr key={sponsor.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {new Date(sponsor.created_at).toLocaleDateString()}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`px-2 py-1 text-xs font-bold rounded ${sponsor.type === 'Guest' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                    {sponsor.type}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm font-medium text-gray-900 dark:text-white">
                    {sponsor.firstName} {sponsor.lastName !== '(Guest)' && sponsor.lastName}
                  </div>
                  {sponsor.organization && sponsor.organization !== 'N/A' && (
                    <div className="text-xs text-gray-600 font-semibold">{sponsor.organization}</div>
                  )}
                  {sponsor.type === 'Alumni' && (
                    <div className="text-xs text-primary font-medium">{sponsor.alumniId}</div>
                  )}
                  <div className="text-xs text-gray-500">{sponsor.mobile}</div>
                  <div className="text-xs text-gray-400">{sponsor.email}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 dark:text-gray-300">
                  {getContributionEventTitle(sponsor.event_id)}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-green-600">
                  ₹{sponsor.amount?.toLocaleString()}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-blue-600 hover:underline">
                  {!sponsor.payment_receipt ? 'No Receipt' : /^https?:/i.test(sponsor.payment_receipt) ? (
                    <a href={sponsor.payment_receipt} target="_blank" rel="noopener noreferrer">View Receipt</a>
                  ) : (
                    <button type="button" onClick={() => openReceipt(sponsor.payment_receipt)} className="hover:underline">View Receipt</button>
                  )}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full
                                    ${sponsor.status === 'approved' ? 'bg-green-100 text-green-800' :
                      sponsor.status === 'rejected' ? 'bg-red-100 text-red-800' :
                        'bg-yellow-100 text-yellow-800'}`}>
                    {sponsor.status}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium space-x-2">
                  {sponsor.status === 'pending' && (
                    <>
                      <button onClick={() => handleSponsorAction(sponsor.id, 'approved')} className="text-green-600 hover:text-green-900 bg-green-50 hover:bg-green-100 px-3 py-1 rounded-md transition-colors">Approve</button>
                      <button onClick={() => handleSponsorAction(sponsor.id, 'rejected')} className="text-red-600 hover:text-red-900 bg-red-50 hover:bg-red-100 px-3 py-1 rounded-md transition-colors">Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {sponsorships.length === 0 && (
              <tr>
                <td colSpan={8} className="px-6 py-10 text-center text-gray-500">No donations or sponsorships found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderInvoicesTable = () => (
    <div className="bg-white dark:bg-dark-card rounded-lg shadow overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50 dark:bg-gray-900/50">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Tax Invoices Ledger</h3>
          <p className="text-xs text-gray-500">Consolidated list of all issued receipts and guest sponsorships.</p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={generateMissingInvoices} className="text-blue-600 hover:text-blue-800 text-sm font-medium mr-2">
            Generate Missing IDs
          </button>
          <button onClick={exportInvoicesToExcel} className="flex items-center gap-2 px-3 py-1.5 bg-green-600 text-white text-sm font-medium rounded hover:bg-green-700 transition">
            <Download size={14} />
            Export Ledger
          </button>
          <button onClick={fetchInvoices} className="text-primary hover:underline text-sm font-medium">Refresh</button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
          <thead className="bg-gray-50 dark:bg-gray-900/50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Date</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Invoice No</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Payer</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Description</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Amount</th>
              <th className="px-6 py-3 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Type</th>
              <th className="px-6 py-3 text-center text-xs font-bold text-gray-500 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-dark-card divide-y divide-gray-200 dark:divide-gray-800">
            {loadingInvoices ? (
              <tr><td colSpan={6} className="px-6 py-8 text-center">Loading ledger...</td></tr>
            ) : invoices.length === 0 ? (
              <tr><td colSpan={6} className="px-6 py-8 text-center text-gray-500">No invoices found.</td></tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {new Date(inv.date).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-mono text-gray-700 dark:text-gray-300">
                    {inv.invoiceNo}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm font-medium text-gray-900 dark:text-white">
                      {inv.payerName}
                    </div>
                    <div className="text-xs text-gray-500">{inv.alumniId !== 'N/A' ? inv.alumniId : ''}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400">
                    {inv.description}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900 dark:text-gray-100">
                    ₹{inv.amount?.toLocaleString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`px-2 py-1 text-xs font-bold rounded ${inv.payerType === 'Guest' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                      {inv.payerType}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-center">
                    <button
                      onClick={() => setViewInvoice(inv)}
                      className="text-blue-600 hover:text-blue-900 transition-colors"
                      title="View Invoice"
                    >
                      <Eye size={18} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  // Search & filter state
  const [query, setQuery] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');

  // debounce delay in ms
  const DEBOUNCE_MS = 300;

  // debounce effect: update debouncedQuery after user stops typing
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  // Normalize helper for comparisons
  const normalize = (s?: string | null) => (s || '').toString().toLowerCase().trim();

  // Filter the user lists based on debouncedQuery and status filter
  const { filteredPending, filteredVerified, filteredRejected, totalMatched } = useMemo(() => {
    const q = normalize(debouncedQuery);

    // helper to check if a user matches the query
    const matchesQuery = (u: UserData) => {
      if (!q) return true;
      const hay = [
        u.personal.firstName,
        u.personal.lastName,
        u.personal.email,
        u.alumniId,
      ].map(normalize).join(' ');
      return hay.includes(q);
    };

    // helper to check status filter
    const matchesStatus = (u: UserData) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'pending') return u.status === 'pending';
      if (statusFilter === 'rejected') return u.status === 'rejected';
      return u.status === 'verified';
    };

    const pending = users.filter(u => u.status === 'pending' && matchesQuery(u) && matchesStatus(u));
    const verified = users.filter(u => u.status === 'verified' && matchesQuery(u) && matchesStatus(u));
    const rejected = users.filter(u => u.status === 'rejected' && matchesQuery(u) && matchesStatus(u));

    return { filteredPending: pending, filteredVerified: verified, filteredRejected: rejected, totalMatched: pending.length + verified.length + rejected.length };
  }, [users, debouncedQuery, statusFilter]);

  const handleVerify = async (id: string) => {
    setVerifying(id);
    try {
      await onVerify(id);
      // update selected status immediately for fast UX
      if (selected && selected.id === id) {
        setSelected(prev => prev ? { ...prev, status: 'verified' } : prev);
      }
    } catch (err) {
      console.error('verify failed', err);
    } finally {
      setVerifying(null);
    }
  };

  const openRejectModal = (userId: string) => {
    setRejectUserId(userId);
    setRejectionComments('');
    setRejectModalOpen(true);
  };

  const handleReject = async () => {
    if (!rejectUserId || !rejectionComments.trim()) {
      alert('Please enter rejection comments');
      return;
    }

    setRejecting(rejectUserId);
    try {
      await onReject(rejectUserId, rejectionComments.trim());
      setRejectModalOpen(false);
      setRejectionComments('');
      setRejectUserId(null);
      // update selected if modal is open
      if (selected && selected.id === rejectUserId) {
        setSelected(prev => prev ? { ...prev, status: 'rejected', rejectionComments: rejectionComments.trim() } : prev);
      }
    } catch (err) {
      console.error('reject failed', err);
      alert('Failed to reject user. Please try again.');
    } finally {
      setRejecting(null);
    }
  };


  const fetchEventRegistrations = async () => {
    setLoadingEvents(true);
    try {
      // Fetch event registrations with alumni_id
      const { data: registrations, error } = await supabase
        .from('event_registrations')
        .select('*')
        .eq('event_id', 'alumni-meet-2026')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!registrations || registrations.length === 0) {
        setEventRegistrations([]);
        return;
      }

      // Fetch personal and contact details for all registered users
      const userIds = registrations.map(r => r.user_id);

      const [personalRes, contactRes, profilesRes] = await Promise.all([
        supabase.from('personal_details').select('user_id, first_name, last_name').in('user_id', userIds),
        supabase.from('contact_details').select('user_id, mobile').in('user_id', userIds),
        supabase.from('profiles').select('id, alumni_id').in('id', userIds),
      ]);

      const personalMap = new Map((personalRes.data || []).map(p => [p.user_id, p]));
      const contactMap = new Map((contactRes.data || []).map(c => [c.user_id, c]));
      const profileMap = new Map((profilesRes.data || []).map(p => [p.id, p]));

      // Transform data for easier usage
      const transformed = registrations.map((reg: any) => {
        const personal = personalMap.get(reg.user_id);
        const contact = contactMap.get(reg.user_id);
        const profile = profileMap.get(reg.user_id);

        return {
          ...reg,
          firstName: personal?.first_name || 'N/A',
          lastName: personal?.last_name || '',
          mobile: contact?.mobile || 'N/A',
          alumniId: profile?.alumni_id || 'Pending',
        };
      });

      setEventRegistrations(transformed);
    } catch (err) {
      console.error('Error fetching event registrations:', err);
    } finally {
      setLoadingEvents(false);
    }
  };

  useEffect(() => {
    if (activeView === 'events') {
      fetchEventRegistrations();
    }
  }, [activeView]);

  const exportToExcel = () => {
    const dataToExport = eventRegistrations.map(reg => ({
      'Registration Date': new Date(reg.created_at).toLocaleDateString(),
      'Alumni ID': reg.alumniId,
      'First Name': reg.firstName,
      'Last Name': reg.lastName,
      'Mobile': reg.mobile,
      'Attending': reg.attending ? 'Yes' : 'No',
      'Total Participants': reg.total_participants,
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Alumni Meet 2026");
    XLSX.writeFile(wb, "Alumni_Meet_2026_Participants.xlsx");
  };

  const exportSponsorshipsToExcel = () => {
    const dataToExport = sponsorships.map(sponsor => ({
      'Date': new Date(sponsor.created_at).toLocaleDateString(),
      'Alumni ID': sponsor.alumniId || sponsor.alumni_id || 'N/A',
      'Event ID': sponsor.event_id || 'N/A',
      'First Name': sponsor.firstName,
      'Last Name': sponsor.lastName,
      'Mobile': sponsor.mobile,
      'Email': sponsor.email,
      'Amount': sponsor.amount,
      'Status': sponsor.status,
      'Payment Receipt': sponsor.payment_receipt || 'N/A'
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sponsorships");
    XLSX.writeFile(wb, "Event_Sponsorships.xlsx");
  };

  const exportVerificationsToExcel = () => {
    const dataToExport = users.map(user => ({
      'Alumni ID': user.alumniId,
      'First Name': user.personal.firstName,
      'Last Name': user.personal.lastName,
      'Email': user.personal.email,
      'Status': user.status,
      'Payment Receipt': !user.paymentReceipt || user.paymentReceipt === 'ALUMNI_MEET_REGISTRATION' ? 'Not uploaded' : 'Uploaded',
      'Rejection Comments': user.rejectionComments || '',
      'Phone': user.contact.mobile,
      'Blood Group': user.personal.bloodGroup,
      'Pass Out Year': user.personal.passOutYear,
      'Highest Qualification': user.personal.highestQualification
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Member_Verifications");
    XLSX.writeFile(wb, "Member_Verifications.xlsx");
  };

  const eventStats = useMemo(() => {
    const totalReg = eventRegistrations.filter(r => r.attending).length;
    const totalPax = eventRegistrations.reduce((acc, curr) => acc + (curr.attending ? (curr.total_participants || 1) : 0), 0);
    const vegCount = eventRegistrations.filter(r => r.attending && r.meal_preference === 'Veg').reduce((acc, curr) => acc + (curr.total_participants || 1), 0);
    const nonVegCount = totalPax - vegCount;

    return { totalReg, totalPax, vegCount, nonVegCount };
  }, [eventRegistrations]);


  const handleApproveEventRegistration = async (registrationId: string) => {
    try {
      const { error } = await supabase
        .from('event_registrations')
        .update({ status: 'approved' })
        .eq('id', registrationId);

      if (error) throw error;

      // Update local state
      setEventRegistrations(prev =>
        prev.map(r => r.id === registrationId ? { ...r, status: 'approved' } : r)
      );

      // Generate Voucher
      const reg = eventRegistrations.find(r => r.id === registrationId);
      if (reg) {
        await generateVoucher(reg.user_id, 'alumni-meet-2026', 'registration', reg.amount_paid || 300);
      }

    } catch (err) {
      console.error('Error approving registration:', err);
      alert('Failed to approve registration');
    }
  };

  const handleRejectEventRegistration = async (registrationId: string) => {
    if (!confirm("Are you sure you want to reject this registration?")) return;

    try {
      const { error } = await supabase
        .from('event_registrations')
        .update({ status: 'rejected' })
        .eq('id', registrationId);

      if (error) throw error;

      // Update local state
      setEventRegistrations(prev =>
        prev.map(r => r.id === registrationId ? { ...r, status: 'rejected' } : r)
      );
    } catch (err) {
      console.error('Error rejecting registration:', err);
      alert('Failed to reject registration');
    }
  };

  return (
    <div className="max-w-7xl mx-auto mt-2 bg-white rounded-3xl shadow-card-hover border border-light-border relative z-10 overflow-hidden">

      {/* Deep Navy Command Bar Header & Tabs */}
      <div className="bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white px-6 py-6 border-b-2 border-gold/60 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-gold-light mb-1">
              DTEAA Administration
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold font-heading tracking-tight text-white">
              Admin Command Center
            </h2>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-slate-200 tabular-nums">
              Total: <strong className="text-white">{users.length}</strong>
            </span>
            <span className="px-3 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 tabular-nums">
              Pending: <strong className="text-white">{users.filter(u => u.status === 'pending').length}</strong>
            </span>
            <span className="px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 tabular-nums">
              Verified: <strong className="text-white">{users.filter(u => u.status === 'verified').length}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-navy-950/60 border border-navy-700/70 p-1.5 rounded-2xl">
          <button
            onClick={() => setActiveView('verifications')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center gap-2
            ${activeView === 'verifications' ? 'bg-gold-light text-navy-950 shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
          >
            <UserCheck className="w-4 h-4" />
            Verifications
          </button>
          <button
            onClick={() => setActiveView('alumni-meet-2027')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center gap-2
            ${activeView === 'alumni-meet-2027' ? 'bg-gold-light text-navy-950 shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
          >
            <CalendarCheck className="w-4 h-4" />
            Alumni Meet 2027
          </button>
          <button
            onClick={() => setActiveView('events')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center gap-2
            ${activeView === 'events' ? 'bg-gold-light text-navy-950 shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
          >
            <Ticket className="w-4 h-4" />
            Registrations
          </button>
          <button
            onClick={() => setActiveView('sponsorships')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center gap-2
            ${activeView === 'sponsorships' ? 'bg-gold-light text-navy-950 shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
          >
            <Heart className="w-4 h-4" />
            Donations &amp; Sponsorships
          </button>
          <button
            onClick={() => setActiveView('invoices')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center gap-2
            ${activeView === 'invoices' ? 'bg-gold-light text-navy-950 shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
          >
            <FileText className="w-4 h-4" />
            Invoices
          </button>
          <button
            onClick={() => setActiveView('manage-events')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center gap-2
            ${activeView === 'manage-events' ? 'bg-gold-light text-navy-950 shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
          >
            <Settings className="w-4 h-4" />
            Manage Events
          </button>
        </div>
      </div>
      <div className="p-5 sm:p-8">
        <InvoiceModal
          isOpen={!!viewInvoice}
          onClose={() => setViewInvoice(null)}
          userName={viewInvoice?.payerName || ''}
          alumniId={viewInvoice?.alumniId || ''}
          invoice={viewInvoice ? {
            code: viewInvoice.invoiceNo,
            created_at: viewInvoice.date,
            amount: viewInvoice.amount,
            type: viewInvoice.category,
            event_id: viewInvoice.eventId
          } : null}
        />

        {activeView === 'events' ? (
          <div className="animate-fade-in space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  Alumni Meet 2026 <span className="text-xs bg-gold-soft text-gold-dark border border-gold/40 px-2.5 py-0.5 rounded-full uppercase font-bold">Upcoming</span>
                </h3>
                <p className="text-sm text-gray-500 dark:text-gray-400">Manage event participants and details.</p>
              </div>
              <button
                onClick={exportToExcel}
                className="flex items-center gap-2 px-4 py-2.5 bg-navy-900 text-white text-sm font-semibold rounded-xl hover:bg-navy-800 transition shadow-sm"
              >
                <Download size={16} className="text-gold-light" />
                Export to Excel
              </button>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl border border-blue-100 dark:border-blue-800">
                <div className="text-blue-600 dark:text-blue-400 font-medium text-sm mb-1">Total Registrations</div>
                <div className="text-2xl font-bold text-blue-900 dark:text-blue-100">{eventStats.totalReg}</div>
              </div>
              <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-xl border border-purple-100 dark:border-purple-800">
                <div className="text-purple-600 dark:text-purple-400 font-medium text-sm mb-1 flex items-center gap-1"><Users size={14} /> Total Participants</div>
                <div className="text-2xl font-bold text-purple-900 dark:text-purple-100">{eventStats.totalPax}</div>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 uppercase font-medium">
                  <tr>
                    <th className="px-6 py-4">Alumni</th>
                    <th className="px-6 py-4">Contact</th>
                    <th className="px-6 py-4 text-center">Attending</th>
                    <th className="px-6 py-4 text-center">Participants</th>
                    <th className="px-6 py-4">Receipt</th>
                    <th className="px-6 py-4 text-center">Status</th>
                    <th className="px-6 py-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {loadingEvents ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-8 text-center text-gray-500">Loading registrations...</td>
                    </tr>
                  ) : eventRegistrations.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-8 text-center text-gray-500">No registrations yet.</td>
                    </tr>
                  ) : (
                    eventRegistrations.map((reg) => (
                      <tr key={reg.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition">
                        <td className="px-6 py-4">
                          <div className="font-semibold text-gray-900 dark:text-white">{reg.firstName} {reg.lastName}</div>
                          <div className="text-xs text-gray-500">{reg.alumniId}</div>
                        </td>
                        <td className="px-6 py-4 text-gray-600 dark:text-gray-300">
                          {reg.mobile}
                        </td>
                        <td className="px-6 py-4 text-center">
                          {reg.attending ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
                              Yes
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">
                              No
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-center font-semibold text-gray-900 dark:text-white">
                          {reg.total_participants}
                        </td>
                        <td className="px-6 py-4">
                          {reg.payment_receipt ? (
                            <a href={reg.payment_receipt} target="_blank" rel="noopener noreferrer" className="block w-12 h-12">
                              <img
                                src={reg.payment_receipt}
                                alt="Receipt"
                                className="w-full h-full object-cover rounded border border-gray-200 dark:border-gray-700 hover:scale-110 transition-transform"
                              />
                            </a>
                          ) : (
                            <span className="text-xs text-gray-400">N/A</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-center">
                          {reg.status === 'approved' && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
                              Approved
                            </span>
                          )}
                          {reg.status === 'rejected' && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">
                              Rejected
                            </span>
                          )}
                          {(reg.status === 'pending' || !reg.status) && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-center">
                          {(!reg.status || reg.status === 'pending') && reg.attending && (
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => handleApproveEventRegistration(reg.id)}
                                className="p-1.5 bg-green-100 text-green-700 rounded hover:bg-green-200"
                                title="Approve"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                              </button>
                              <button
                                onClick={() => handleRejectEventRegistration(reg.id)}
                                className="p-1.5 bg-red-100 text-red-700 rounded hover:bg-red-200"
                                title="Reject"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeView === 'sponsorships' ? (
          renderSponsorshipsTable()
        ) : activeView === 'invoices' ? (
          renderInvoicesTable()
        ) : activeView === 'manage-events' ? (
          <AdminEventManager />
        ) : activeView === 'alumni-meet-2027' ? (
          <AlumniMeetAdmin users={users} />
        ) : (
          <>
            {/* Search & Filters */}
            <div className="mb-5 flex flex-col sm:flex-row sm:items-center sm:space-x-4 gap-3">
              <div className="flex-1">
                <label className="block text-sm text-light-text-secondary dark:text-dark-text-secondary mb-1">Search</label>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name, email or alumni ID..."
                  className="w-full px-3 py-2 text-light-text-primary dark:text-dark-text-primary bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all duration-200 placeholder-gray-400"
                />
                <p className="text-xs text-gray-400 mt-1">Search is debounced by {DEBOUNCE_MS}ms to improve typing performance.</p>
              </div>

              <div className="w-48">
                <label className="block text-sm text-light-text-secondary dark:text-dark-text-secondary mb-1">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="w-full px-3 py-2 text-light-text-primary dark:text-dark-text-primary bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all duration-200"
                >
                  <option value="all">All</option>
                  <option value="pending">Pending</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <div className="flex items-end space-x-2">
                <button
                  onClick={exportVerificationsToExcel}
                  className="px-4 py-2 bg-green-600 text-white rounded text-sm hover:bg-green-700 transition flex items-center gap-2"
                >
                  <Download size={16} />
                  Export to Excel
                </button>
                <button
                  onClick={() => { setQuery(''); setStatusFilter('all'); }}
                  className="px-3 py-2 border border-light-border dark:border-dark-border rounded text-sm text-light-text-primary dark:text-dark-text-primary bg-light-bg dark:bg-dark-bg hover:bg-gray-50 dark:hover:bg-gray-700 transition"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Counts */}
            <div className="mb-6 flex items-center justify-between">
              <div className="text-sm text-light-text-secondary dark:text-dark-text-secondary">
                Showing <span className="font-semibold text-light-text-primary dark:text-dark-text-primary">{totalMatched}</span> of <span className="font-semibold text-light-text-primary dark:text-dark-text-primary">{users.length}</span> users
              </div>
              <div className="text-sm text-light-text-secondary dark:text-dark-text-secondary">
                <span className="mr-3">Pending: <span className="font-medium text-light-text-primary dark:text-dark-text-primary">{filteredPending.length}</span></span>
                <span className="mr-3">Verified: <span className="font-medium text-light-text-primary dark:text-dark-text-primary">{filteredVerified.length}</span></span>
                <span>Rejected: <span className="font-medium text-light-text-primary dark:text-dark-text-primary">{filteredRejected.length}</span></span>
              </div>
            </div>

            {/* Pending Verifications */}
            <section className="mb-8">
              <h3 className="text-lg text-yellow-700 dark:text-yellow-500 font-semibold mb-3">
                Pending Verifications ({filteredPending.length})
              </h3>

              {filteredPending.length === 0 ? (
                <div className="text-sm text-gray-500 dark:text-gray-400">No pending verifications found.</div>
              ) : (
                <div className="space-y-3">
                  {filteredPending.map(user => (
                    <div
                      key={user.id}
                      className="flex items-center justify-between p-3 border border-yellow-100 dark:border-yellow-900/30 rounded-lg bg-yellow-50/50 dark:bg-yellow-900/10 hover:bg-yellow-100/50 dark:hover:bg-yellow-900/20 transition cursor-pointer"
                    >
                      <div className="flex items-center space-x-4 flex-1" onClick={() => setSelected(user)}>
                        {/* Profile Picture */}
                        <div className="flex-shrink-0">
                          {user.personal.profilePhoto ? (
                            <img
                              src={user.personal.profilePhoto}
                              alt={`${user.personal.firstName} ${user.personal.lastName}`}
                              className="w-12 h-12 rounded-full object-cover border-2 border-primary"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary to-primary-hover flex items-center justify-center text-white font-bold text-lg">
                              {(user.personal.firstName?.charAt(0) || '') + (user.personal.lastName?.charAt(0) || '')}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="font-semibold text-light-text-primary dark:text-dark-text-primary">
                            {user.personal.firstName} {user.personal.lastName}
                          </div>
                          <div className="text-sm text-light-text-secondary dark:text-dark-text-secondary">
                            {user.personal.email}
                          </div>
                        </div>

                        {user.paymentReceipt ? (
                          <img
                            src={user.paymentReceipt}
                            alt="receipt"
                            className="w-16 h-12 object-cover rounded border border-gray-200 dark:border-gray-700"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                          />
                        ) : (
                          <div className="text-xs text-red-500 dark:text-red-400">No receipt</div>
                        )}
                      </div>

                      <div className="flex items-center space-x-2 ml-4">
                        <div className="text-sm mr-2 text-right hidden sm:block">
                          <div className="text-xs text-gray-500 dark:text-gray-400">Payment Receipt:</div>
                          <div className={`text-sm ${!user.paymentReceipt || user.paymentReceipt === 'ALUMNI_MEET_REGISTRATION' ? 'text-red-500 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
                            {!user.paymentReceipt || user.paymentReceipt === 'ALUMNI_MEET_REGISTRATION' ? 'Not uploaded' : 'Uploaded'}
                          </div>
                        </div>
                        <button
                          onClick={() => handleVerify(user.id)}
                          className={`px-3 py-2 rounded text-white text-sm whitespace-nowrap ${verifying === user.id ? 'bg-green-700' : 'bg-green-600 hover:bg-green-700'}`}
                          disabled={verifying === user.id}
                        >
                          {verifying === user.id ? 'Approving...' : 'Approve'}
                        </button>
                        <button
                          onClick={() => openRejectModal(user.id)}
                          className="px-3 py-2 rounded text-white text-sm bg-red-600 hover:bg-red-700 whitespace-nowrap"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Rejected Members */}
            {filteredRejected.length > 0 && (
              <section className="mb-8">
                <h3 className="text-lg text-red-700 dark:text-red-500 font-semibold mb-3">
                  Rejected Members ({filteredRejected.length})
                </h3>
                <div className="space-y-3">
                  {filteredRejected.map(user => (
                    <div
                      key={user.id}
                      className="flex items-center justify-between p-3 border border-red-100 dark:border-red-900/30 rounded-lg bg-red-50/50 dark:bg-red-900/10 hover:bg-red-100/50 dark:hover:bg-red-900/20 transition cursor-pointer"
                      onClick={() => setSelected(user)}
                    >
                      <div className="flex items-center space-x-3">
                        <div className="flex-shrink-0">
                          {user.personal.profilePhoto ? (
                            <img
                              src={user.personal.profilePhoto}
                              alt={`${user.personal.firstName} ${user.personal.lastName}`}
                              className="w-12 h-12 rounded-full object-cover border-2 border-red-400"
                              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-red-400 to-red-600 flex items-center justify-center text-white font-bold text-lg">
                              {(user.personal.firstName?.charAt(0) || '') + (user.personal.lastName?.charAt(0) || '')}
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-light-text-primary dark:text-dark-text-primary">
                            {user.personal.firstName} {user.personal.lastName}
                          </div>
                          <div className="text-sm text-light-text-secondary dark:text-dark-text-secondary">{user.personal.email}</div>
                          {(user as any).rejectionComments && (
                            <div className="text-xs text-red-600 dark:text-red-400 mt-1">Reason: {(user as any).rejectionComments}</div>
                          )}
                        </div>
                      </div>
                      <div className="text-sm text-red-600 dark:text-red-400 font-medium whitespace-nowrap">Rejected</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Verified Members */}
            <section>
              <h3 className="text-lg text-green-700 dark:text-green-500 font-semibold mb-3">
                Verified Members ({filteredVerified.length})
              </h3>

              {filteredVerified.length === 0 ? (
                <div className="text-sm text-gray-500 dark:text-gray-400">No verified members found.</div>
              ) : (
                <div className="space-y-3">
                  {filteredVerified.map(user => (
                    <div
                      key={user.id}
                      className="p-3 border border-light-border dark:border-dark-border rounded-lg bg-white dark:bg-gray-800 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer transition"
                      onClick={() => setSelected(user)}
                    >
                      <div className="flex items-center space-x-3">
                        {/* Profile Picture */}
                        <div className="flex-shrink-0">
                          {user.personal.profilePhoto ? (
                            <img
                              src={user.personal.profilePhoto}
                              alt={`${user.personal.firstName} ${user.personal.lastName}`}
                              className="w-12 h-12 rounded-full object-cover border-2 border-green-500"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-green-500 to-green-600 flex items-center justify-center text-white font-bold text-lg">
                              {(user.personal.firstName?.charAt(0) || '') + (user.personal.lastName?.charAt(0) || '')}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="font-semibold text-light-text-primary dark:text-dark-text-primary">
                            {user.personal.firstName} {user.personal.lastName}
                          </div>
                          <div className="text-sm text-light-text-secondary dark:text-dark-text-secondary">{user.personal.email}</div>
                        </div>
                      </div>
                      <div className="text-sm text-green-600 dark:text-green-400 font-medium whitespace-nowrap">Verified</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Modal */}
            {selected && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in">
                <div className="bg-white dark:bg-dark-card rounded-lg w-full max-w-4xl p-6 relative overflow-y-auto max-h-[90vh] shadow-2xl border border-light-border dark:border-dark-border">
                  <button
                    className="absolute top-3 right-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                    onClick={() => setSelected(null)}
                  >
                    ✕
                  </button>

                  {/* Modal Header with Profile Picture */}
                  <div className="flex items-center gap-4 mb-6">
                    {/* Profile Picture */}
                    <div className="flex-shrink-0">
                      {selected.personal.profilePhoto ? (
                        <img
                          src={selected.personal.profilePhoto}
                          alt={`${selected.personal.firstName} ${selected.personal.lastName}`}
                          className="w-20 h-20 rounded-full object-cover border-4 border-primary shadow-lg"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-full bg-gradient-to-br from-primary to-primary-hover flex items-center justify-center text-white font-bold text-2xl shadow-lg">
                          {(selected.personal.firstName?.charAt(0) || '') + (selected.personal.lastName?.charAt(0) || '')}
                        </div>
                      )}
                    </div>

                    {/* User Info */}
                    <div>
                      <h3 className="text-xl font-semibold text-light-text-primary dark:text-dark-text-primary">
                        {selected.personal.firstName} {selected.personal.lastName}
                      </h3>
                      <div className="text-sm text-light-text-secondary dark:text-dark-text-secondary">{selected.personal.email}</div>
                      {selected.alumniId && (
                        <div className="text-sm font-medium text-primary mt-1">ID: {selected.alumniId}</div>
                      )}
                    </div>
                  </div>

                  {/* Personal + Contact */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div className="text-light-text-primary dark:text-dark-text-primary">
                      <h4 className="font-semibold mb-1 text-light-text-secondary dark:text-dark-text-secondary">Personal Details</h4>
                      <p><b>DOB:</b> {selected.personal.dob || '—'}</p>
                      <p><b>Pass Out Year:</b> {selected.personal.passOutYear || '—'}</p>
                      <p><b>Qualification:</b> {selected.personal.highestQualification || '—'}</p>
                      <p><b>Blood Group:</b> {selected.personal.bloodGroup || '—'}</p>
                    </div>
                    <div className="text-light-text-primary dark:text-dark-text-primary">
                      <h4 className="font-semibold mb-1 text-light-text-secondary dark:text-dark-text-secondary">Contact Details</h4>
                      <p><b>Present Address:</b> {[
                        selected.contact.presentAddress?.city,
                        selected.contact.presentAddress?.state,
                        selected.contact.presentAddress?.country
                      ].filter(Boolean).join(', ') || '—'}{selected.contact.presentAddress?.pincode ? ` - ${selected.contact.presentAddress.pincode}` : ''}</p>
                      {selected.contact.sameAsPresentAddress ? (
                        <p><b>Permanent Address:</b> Same as present address</p>
                      ) : (
                        <p><b>Permanent Address:</b> {[
                          selected.contact.permanentAddress?.city,
                          selected.contact.permanentAddress?.state,
                          selected.contact.permanentAddress?.country
                        ].filter(Boolean).join(', ') || '—'}{selected.contact.permanentAddress?.pincode ? ` - ${selected.contact.permanentAddress.pincode}` : ''}</p>
                      )}
                      <p><b>Mobile:</b> {selected.contact.mobile || '—'}</p>
                    </div>
                  </div>

                  {/* Experience Section */}
                  <div className="mb-6">
                    <h4 className="font-semibold mb-2 text-light-text-primary dark:text-dark-text-primary">Professional Experience</h4>
                    {selected.experience?.employee?.length > 0 ? (
                      <>
                        <h5 className="font-medium text-light-text-secondary dark:text-dark-text-secondary mb-1">Employee Experience</h5>
                        {selected.experience.employee.map(exp => (
                          <div
                            key={exp.id}
                            className="p-3 border-l-4 border-yellow-500 bg-yellow-50 dark:bg-yellow-900/20 rounded-r-md mb-2"
                          >
                            <p className="font-semibold text-light-text-primary dark:text-dark-text-primary">
                              {exp.designation} @ {exp.companyName}
                            </p>
                            <p className="text-sm text-gray-600 dark:text-gray-400">
                              {exp.startDate || '—'} - {exp.isCurrentEmployer ? 'Present' : exp.endDate || '—'}
                            </p>
                            <p className="text-sm text-gray-600 dark:text-gray-400">
                              {[exp.city, exp.state, exp.country].filter(Boolean).join(', ') || '—'}
                            </p>
                          </div>
                        ))}
                      </>
                    ) : (
                      <p className="text-sm text-gray-500 dark:text-gray-400 mb-2">No employee experience.</p>
                    )}

                    {selected.experience?.entrepreneur?.length > 0 && (
                      <>
                        <h5 className="font-medium text-light-text-secondary dark:text-dark-text-secondary mb-1 mt-4">Entrepreneur Experience</h5>
                        {selected.experience.entrepreneur.map(exp => (
                          <div
                            key={exp.id}
                            className="p-3 border-l-4 border-green-500 bg-green-50 dark:bg-green-900/20 rounded-r-md mb-2"
                          >
                            <p className="font-semibold text-light-text-primary dark:text-dark-text-primary">{exp.companyName}</p>
                            <p className="text-sm text-gray-600 dark:text-gray-400">{exp.natureOfBusiness}</p>
                            <p className="text-sm text-gray-600 dark:text-gray-400">{[exp.city, exp.state, exp.country].filter(Boolean).join(', ') || '—'}</p>
                          </div>
                        ))}
                      </>
                    )}

                    {selected.experience?.isOpenToWork && (
                      <div className="mt-4 p-3 border-l-4 border-blue-500 bg-blue-50 dark:bg-blue-900/20 rounded-r-md">
                        <h5 className="font-semibold text-blue-700 dark:text-blue-400">Open to Work</h5>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          Skills: {selected.experience.openToWorkDetails?.technicalSkills || '—'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Payment Receipt */}
                  <div className="mb-4">
                    <h4 className="font-semibold mb-2 text-light-text-primary dark:text-dark-text-primary">Payment Receipt</h4>
                    {selected.paymentReceipt ? (
                      <div>
                        <img
                          src={selected.paymentReceipt}
                          alt="Payment Receipt"
                          className="max-h-[400px] w-full object-contain border border-gray-200 dark:border-gray-700 rounded bg-black/5"
                        />
                        <a
                          href={selected.paymentReceipt}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 dark:text-blue-400 text-sm mt-2 inline-block hover:underline"
                        >
                          Open in new tab
                        </a>
                      </div>
                    ) : (
                      <p className="text-sm text-red-500 dark:text-red-400">No receipt uploaded.</p>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="flex justify-between items-center mt-6 pt-4 border-t border-light-border dark:border-dark-border">
                    <div className="text-sm text-light-text-secondary dark:text-dark-text-secondary">
                      <b>Status:</b>{' '}
                      <span className={selected.status === 'verified' ? 'text-green-700 dark:text-green-400' : 'text-yellow-700 dark:text-yellow-500'}>
                        {selected.status}
                      </span>
                    </div>
                    <div className="flex space-x-2">
                      {selected.status !== 'verified' && (
                        <>
                          <button
                            onClick={() => handleVerify(selected.id)}
                            className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
                          >
                            {verifying === selected.id ? 'Approving...' : 'Approve'}
                          </button>
                          <button
                            onClick={() => { openRejectModal(selected.id); setSelected(null); }}
                            className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => setSelected(null)}
                        className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Rejection Modal */}
            {rejectModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in">
                <div className="bg-white dark:bg-dark-card rounded-lg w-full max-w-md p-6 relative shadow-xl border border-light-border dark:border-dark-border">
                  <button
                    className="absolute top-3 right-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                    onClick={() => {
                      setRejectModalOpen(false);
                      setRejectionComments('');
                      setRejectUserId(null);
                    }}
                  >
                    ✕
                  </button>

                  <h3 className="text-xl font-semibold mb-4 text-red-600 dark:text-red-400">Reject Registration</h3>

                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                    Please provide a reason for rejecting this registration. The user will see this message when they log in.
                  </p>

                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Rejection Comments <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      value={rejectionComments}
                      onChange={(e) => setRejectionComments(e.target.value)}
                      placeholder="e.g., Payment receipt is unclear, please upload a clearer image..."
                      rows={4}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent bg-white dark:bg-gray-800 text-light-text-primary dark:text-dark-text-primary"
                    />
                  </div>

                  <div className="flex justify-end space-x-3">
                    <button
                      onClick={() => {
                        setRejectModalOpen(false);
                        setRejectionComments('');
                        setRejectUserId(null);
                      }}
                      className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleReject}
                      disabled={rejecting !== null || !rejectionComments.trim()}
                      className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
                    >
                      {rejecting ? 'Rejecting...' : 'Confirm Rejection'}
                    </button>
                  </div>
                </div>
              </div>
            )}

          </>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
