import React, { useState } from 'react';
import { motion } from 'framer-motion';
import DashboardNavbar from './DashboardNavbar';
import WelcomeCard from './WelcomeCard';
import ProfileCompletenessCard from './ProfileCompletenessCard';
import QuickActionsCard from './QuickActionsCard';
import UpcomingEventsSection, { Event } from './UpcomingEventsSection';
import ProfileEditForm from './ProfileEditForm';
import AlumniDirectory from './AlumniDirectory';
import ProfilePage from '../ProfilePage';
import PrivacySettingsTab from './PrivacySettingsTab';
import Footer from '../home/Footer';
import { supabase } from '../../lib/supabaseClient';
import type { UserData } from '../../types';
import EventRegistrationModal from './EventRegistrationModal';
import SponsorModal from './SponsorModal';
import SponsorPromoPopup from '../SponsorPromoPopup';
import VoucherCard from './VoucherCard';
import InvoiceModal from './InvoiceModal';
import { Heart } from 'lucide-react';
import PaymentInfoCard from './PaymentInfoCard';
import EventAnnouncement from '../events/EventAnnouncement';
import DonationPopup from '../events/DonationPopup';
import { isEventOver, useAlumniMeet } from '../../lib/alumniMeet';
import { getContributionEventTitle } from '../../lib/donations';

interface DashboardProps {
  userData: UserData;
  onLogout: () => void;
  onUserDataUpdate?: (updatedData: UserData) => void;
  onHomeClick?: () => void;
  onEventRegister: () => void;
}

// Mock events data - Replace with actual API call
const mockEvents: Event[] = [
  {
    id: 'alumni-meet-2026',
    title: 'Alumni Meet 2026',
    date: '2026-01-25',
    location: 'Dindigul Tool Engineering Alumni Association',
    description: 'Join us for a day of nostalgia, networking, and celebration.',
  },
];

const Dashboard: React.FC<DashboardProps> = ({ userData, onLogout, onUserDataUpdate, onHomeClick, onEventRegister }) => {
  const { event: alumniMeet, registration: alumniMeetRegistration } = useAlumniMeet(userData.id);
  const [isDonationOpen, setIsDonationOpen] = useState(false);
  // Initialize tab from URL query param or default to 'dashboard'
  const getInitialTab = () => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab && ['dashboard', 'directory', 'events', 'profile', 'privacy'].includes(tab)) {
      return tab as 'dashboard' | 'directory' | 'events' | 'profile' | 'privacy';
    }
    return 'dashboard';
  };

  const [activeTab, setActiveTab] = useState<'dashboard' | 'directory' | 'events' | 'profile' | 'privacy'>(getInitialTab);
  const [events, setEvents] = useState<Event[]>(mockEvents);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editInitialStep, setEditInitialStep] = useState(0);
  const [localUserData, setLocalUserData] = useState<UserData>(userData);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Sync state -> URL
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (activeTab === 'dashboard') {
      params.delete('tab');
    } else {
      params.set('tab', activeTab);
    }

    // Construct new URL
    const newUrl = `${window.location.pathname}${params.toString() ? '?' + params.toString() : ''}`;

    // Only push if changed to avoid loops/noise
    if (window.location.search !== (params.toString() ? '?' + params.toString() : '')) {
      window.history.pushState({}, '', newUrl);
    }
  }, [activeTab]);

  // Sync URL -> State (Back/Forward support)
  React.useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab && ['dashboard', 'directory', 'events', 'profile', 'privacy'].includes(tab)) {
        setActiveTab(tab as any);
      } else {
        setActiveTab('dashboard');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sponsorship State
  const [isSponsorModalOpen, setIsSponsorModalOpen] = useState(false);
  const [hasSponsored, setHasSponsored] = useState(false);
  const [showPromoPopup, setShowPromoPopup] = useState(false);
  const [sponsorships, setSponsorships] = useState<any[]>([]);
  const [vouchers, setVouchers] = useState<any[]>([]); // These are now Invoices
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);

  const fetchRegistrations = async () => {
    if (!userData.id) return;

    try {
      // 1. Fetch Registrations
      const { data: regData } = await supabase
        .from('event_registrations')
        .select('event_id, status')
        .eq('user_id', userData.id);

      // 2. Fetch Sponsorships
      const { data: sponsorData } = await supabase
        .from('event_sponsorships')
        .select('id, status, amount, event_id, created_at')
        .eq('user_id', userData.id)
        .order('created_at', { ascending: false });

      // 3. Fetch E-Vouchers
      console.log('Fetching vouchers for user:', userData.id);
      const { data: voucherData, error: voucherError } = await supabase
        .from('e_vouchers')
        .select('*')
        .eq('user_id', userData.id)
        .order('created_at', { ascending: false });

      if (voucherError) console.error('Error fetching vouchers:', voucherError);
      console.log('Voucher Data:', voucherData);

      const isRegisteredForAny = regData && regData.length > 0;
      const alreadySponsored = sponsorData && sponsorData.length > 0;
      setHasSponsored(!!alreadySponsored);
      setSponsorships(sponsorData || []);
      setVouchers(voucherData || []);

      // Show popup if NOT sponsored yet AND there are future events
      const hasFutureEvents = mockEvents.some(e => new Date(e.date) >= new Date());
      if (!alreadySponsored && hasFutureEvents) {
        // slight delay for better UX
        setTimeout(() => setShowPromoPopup(true), 2000);
      }

      if (regData) {
        const registrationMap = new Map(regData.map((r: any) => [r.event_id, r.status]));

        // Merge with mockEvents
        const updatedEvents = mockEvents.map(event => ({
          ...event,
          registrationStatus: registrationMap.get(event.id) as any || null
        }));
        setEvents(updatedEvents);
      }
    } catch (err) {
      console.error("Error fetching data:", err);
    }
  };

  React.useEffect(() => {
    fetchRegistrations();
  }, [userData.id]);

  const handleSponsorClick = (eventId: string) => {
    setSelectedEventId(eventId);
    setIsSponsorModalOpen(true);
    setShowPromoPopup(false); // Close popup if opened via button
  };

  const handleSponsorSuccess = () => {
    setHasSponsored(true);
    fetchRegistrations(); // Refresh data
  };

  const handleViewDirectory = () => {
    setActiveTab('directory');
  };

  const handleViewEvents = () => {
    setActiveTab('events');
  };

  const handleViewProfile = () => {
    setActiveTab('profile');
  };

  const getFirstIncompleteStep = (data: UserData): number => {
    // Step 0: Personal - check required fields
    const p = data.personal;
    if (!p.firstName || !p.lastName || !p.passOutYear || !p.dob || !p.bloodGroup || !p.highestQualification || !p.email) {
      return 0;
    }
    // Step 1: Contact - check required fields
    const c = data.contact;
    if (!c.mobile || !c.presentAddress?.country || !c.presentAddress?.state || !c.presentAddress?.city) {
      return 1;
    }
    // Step 2: Experience - optional but if empty, suggest
    if (data.experience.employee.length === 0 && data.experience.entrepreneur.length === 0) {
      return 2;
    }
    // Step 3: Privacy
    return 3;
  };

  const handleCompleteProfile = () => {
    const step = getFirstIncompleteStep(localUserData);
    setEditInitialStep(step);
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (updatedData: UserData) => {
    try {
      // Upload profile photo if it's a base64 string (new upload)
      let profilePhotoUrl = updatedData.personal.profilePhoto;

      if (profilePhotoUrl && profilePhotoUrl.startsWith('data:')) {
        const response = await fetch(profilePhotoUrl);
        const blob = await response.blob();
        const photoFileName = `${updatedData.id}/profile_${Date.now()}.jpg`;

        const { error: photoUploadError } = await supabase.storage
          .from('photos')
          .upload(photoFileName, blob, {
            contentType: 'image/jpeg',
            upsert: true
          });

        if (!photoUploadError) {
          const { data: photoUrlData } = supabase.storage.from('photos').getPublicUrl(photoFileName);
          profilePhotoUrl = photoUrlData?.publicUrl || profilePhotoUrl;
        }
      }

      // Update normalized tables
      // 1. Update profiles table
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ profile_photo: profilePhotoUrl })
        .eq('id', updatedData.id);

      if (profileError) {
        console.error('Profile update error:', profileError);
        alert(`Failed to update profile: ${profileError.message}`);
        return;
      }

      // 2. Update personal_details table
      await supabase
        .from('personal_details')
        .update({
          first_name: updatedData.personal.firstName,
          last_name: updatedData.personal.lastName,
          pass_out_year: updatedData.personal.passOutYear,
          dob: updatedData.personal.dob || null,
          blood_group: updatedData.personal.bloodGroup,
          email: updatedData.personal.email,
          alt_email: updatedData.personal.altEmail,
          highest_qualification: updatedData.personal.highestQualification,
          specialization: updatedData.personal.specialization,
        })
        .eq('user_id', updatedData.id);

      // 3. Update contact_details table
      await supabase
        .from('contact_details')
        .update({
          present_city: updatedData.contact.presentAddress.city,
          present_state: updatedData.contact.presentAddress.state,
          present_pincode: updatedData.contact.presentAddress.pincode,
          present_country: updatedData.contact.presentAddress.country,
          permanent_city: updatedData.contact.permanentAddress.city,
          permanent_state: updatedData.contact.permanentAddress.state,
          permanent_pincode: updatedData.contact.permanentAddress.pincode,
          permanent_country: updatedData.contact.permanentAddress.country,
          same_as_present_address: updatedData.contact.sameAsPresentAddress,
          mobile: updatedData.contact.mobile,
          telephone: updatedData.contact.telephone,
        })
        .eq('user_id', updatedData.id);

      // 4. Update employee_experiences (delete and re-insert)
      await supabase.from('employee_experiences').delete().eq('user_id', updatedData.id);
      if (updatedData.experience.employee.length > 0) {
        const { data: profileData } = await supabase.from('profiles').select('alumni_id').eq('id', updatedData.id).single();
        const alumniId = profileData?.alumni_id;
        const employeeRows = updatedData.experience.employee.map(emp => ({
          user_id: updatedData.id,
          alumni_id: alumniId,
          company_name: emp.companyName,
          designation: emp.designation,
          start_date: emp.startDate || null,
          end_date: emp.endDate || null,
          is_current_employer: emp.isCurrentEmployer,
          city: emp.city,
          state: emp.state,
          country: emp.country,
        }));
        await supabase.from('employee_experiences').insert(employeeRows);
      }

      // 5. Update entrepreneur_experiences (delete and re-insert)
      await supabase.from('entrepreneur_experiences').delete().eq('user_id', updatedData.id);
      if (updatedData.experience.entrepreneur.length > 0) {
        const { data: profileData } = await supabase.from('profiles').select('alumni_id').eq('id', updatedData.id).single();
        const alumniId = profileData?.alumni_id;
        const entrepreneurRows = updatedData.experience.entrepreneur.map(ent => ({
          user_id: updatedData.id,
          alumni_id: alumniId,
          company_name: ent.companyName,
          nature_of_business: ent.natureOfBusiness,
          city: ent.city,
          state: ent.state,
          country: ent.country,
        }));
        await supabase.from('entrepreneur_experiences').insert(entrepreneurRows);
      }

      // 6. Update open_to_work_details
      await supabase
        .from('open_to_work_details')
        .update({
          is_open_to_work: updatedData.experience.isOpenToWork,
          technical_skills: updatedData.experience.openToWorkDetails.technicalSkills,
          certifications: updatedData.experience.openToWorkDetails.certifications,
          soft_skills: updatedData.experience.openToWorkDetails.softSkills,
          other: updatedData.experience.openToWorkDetails.other,
        })
        .eq('user_id', updatedData.id);

      // 7. Update privacy_settings
      await supabase
        .from('privacy_settings')
        .update({
          show_email: updatedData.privacy?.showEmail ?? true,
          show_phone: updatedData.privacy?.showPhone ?? false,
          show_company: updatedData.privacy?.showCompany ?? false,
          show_location: updatedData.privacy?.showLocation ?? false,
        })
        .eq('user_id', updatedData.id);

      // Update local state
      const newUserData = {
        ...updatedData,
        personal: {
          ...updatedData.personal,
          profilePhoto: profilePhotoUrl,
        },
      };
      setLocalUserData(newUserData);

      // Notify parent component
      if (onUserDataUpdate) {
        onUserDataUpdate(newUserData);
      }

      setIsEditingProfile(false);
      alert('Profile updated successfully!');
    } catch (err) {
      console.error('Save profile error:', err);
      alert('Failed to save profile. Please try again.');
    }
  };

  const handleCancelEdit = () => {
    setIsEditingProfile(false);
  };

  const handleEventDetails = (eventId: string) => {
    // If registered, maybe just show details or edit?
    // For now, simple logic: if it's the specific event, open modal
    if (eventId === 'alumni-meet-2026') {
      setSelectedEventId(eventId);
      setIsEventModalOpen(true);
    } else {
      console.log('View event details:', eventId);
      setActiveTab('events');
    }
  };

  const handleBrowseAllEvents = () => {
    setActiveTab('events');
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.4,
        ease: 'easeOut',
      },
    },
  };

  const canDonate = !!alumniMeet && !isEventOver(alumniMeet);
  const alumniMeetAnnouncement = alumniMeet && (
    <EventAnnouncement
      event={alumniMeet}
      registration={alumniMeetRegistration}
      onDonate={() => setIsDonationOpen(true)}
      onRegister={onEventRegister}
    />
  );

  const renderContent = () => {
    // Show edit profile form if editing
    if (isEditingProfile) {
      return (
        <ProfileEditForm
          userData={localUserData}
          onSave={handleSaveProfile}
          onCancel={handleCancelEdit}
          initialStep={editInitialStep}
        />
      );
    }

    switch (activeTab) {
      case 'dashboard':
        return (
          <motion.div
            key="dashboard-content"
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-6"
          >
            {alumniMeetAnnouncement}

            {/* Top Row - 3 Column Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <motion.div variants={itemVariants}>
                <WelcomeCard
                  userName={localUserData.personal.firstName || 'User'}
                  role={localUserData.title || 'Alumni'}
                  status={localUserData.status}
                  profilePhoto={localUserData.personal.profilePhoto}
                />
              </motion.div>

              <motion.div variants={itemVariants}>
                <ProfileCompletenessCard
                  userData={localUserData}
                  onCompleteProfile={handleCompleteProfile}
                />
              </motion.div>

              <motion.div variants={itemVariants} className="md:col-span-2 lg:col-span-1">
                <QuickActionsCard
                  onViewDirectory={handleViewDirectory}
                  onViewEvents={handleViewEvents}
                  onViewProfile={handleViewProfile}
                />
              </motion.div>
            </div>

            {/* Payment Info for Pending/Rejected Users */}
            {localUserData.status !== 'verified' && (
              <motion.div variants={itemVariants}>
                <PaymentInfoCard
                  status={localUserData.status}
                  rejectionComments={localUserData.rejectionComments}
                />
              </motion.div>
            )}

            {/* My E-Vouchers - Show only if exists */}
            {/* My E-Vouchers - Show only if exists */}
            {vouchers.length > 0 && (
              <div className="animate-fade-in">
                <h3 className="text-lg font-bold text-navy-900 font-heading mb-4 flex items-center gap-2.5">
                  <span className="w-1.5 h-6 bg-gradient-to-b from-gold to-gold-dark rounded-full" />
                  Payment Receipts
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {vouchers.map(v => (
                    <div key={v.id} onClick={() => setSelectedInvoice(v)} className="cursor-pointer transition-transform hover:-translate-y-0.5" title="Click to view Invoice">
                      <VoucherCard voucher={v} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Upcoming Events - Full Width (only show future events on dashboard) */}
            {events.filter(e => new Date(e.date) >= new Date()).length > 0 && (
              <motion.div variants={itemVariants}>
                <UpcomingEventsSection
                  events={events.filter(e => new Date(e.date) >= new Date())}
                  onViewDetails={handleEventDetails}
                  onBrowseAll={handleBrowseAllEvents}
                  onSponsorClick={handleSponsorClick}
                />
              </motion.div>
            )}

            {/* My Contributions Section */}
            {/* My Contributions Section */}
            {hasSponsored && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4 }}
              >
                <div className="bg-white rounded-2xl shadow-card border border-light-border p-6 overflow-hidden">
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                    <div>
                      <h2 className="text-xl font-bold text-navy-900 font-heading flex items-center gap-2">
                        <Heart className="w-5 h-5 text-gold-dark" />
                        My Contributions
                      </h2>
                      <p className="text-sm text-light-text-secondary mt-1">Thank you for supporting our alumni community.</p>
                    </div>
                    <button
                      onClick={() => canDonate ? setIsDonationOpen(true) : handleSponsorClick('alumni-meet-2026')}
                      className="w-full md:w-auto px-4 py-2.5 bg-gold-soft border border-gold/40 text-gold-dark rounded-xl hover:bg-gold/20 transition-colors font-semibold text-sm flex items-center justify-center gap-2"
                    >
                      <Heart className="w-4 h-4" />
                      {canDonate ? 'Donate' : 'Sponsor More'}
                    </button>
                  </div>

                  {/* Desktop Table View */}
                  <div className="hidden md:block overflow-x-auto rounded-xl border border-light-border">
                    <table className="min-w-full divide-y divide-light-border">
                      <thead className="bg-light-bg">
                        <tr>
                          <th scope="col" className="px-6 py-3.5 text-left text-xs font-bold text-light-text-muted uppercase tracking-wider">
                            Event
                          </th>
                          <th scope="col" className="px-6 py-3.5 text-left text-xs font-bold text-light-text-muted uppercase tracking-wider">
                            Date
                          </th>
                          <th scope="col" className="px-6 py-3.5 text-left text-xs font-bold text-light-text-muted uppercase tracking-wider">
                            Amount
                          </th>
                          <th scope="col" className="px-6 py-3.5 text-left text-xs font-bold text-light-text-muted uppercase tracking-wider">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-light-border">
                        {sponsorships.map((sponsor) => (
                          <tr key={sponsor.id} className="hover:bg-light-bg/70 transition-colors">
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-navy-900">
                              {getContributionEventTitle(sponsor.event_id)}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-light-text-secondary tabular-nums">
                              {new Date(sponsor.created_at).toLocaleDateString()}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-extrabold text-navy-900 tabular-nums">
                              ₹{sponsor.amount}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`px-2.5 py-1 inline-flex text-xs font-semibold rounded-full border
                                ${sponsor.status === 'approved' ? 'bg-success-bg text-success-text border-success-border' :
                                  sponsor.status === 'rejected' ? 'bg-error-bg text-error-text border-error-border' :
                                    'bg-warning-bg text-warning-text border-warning-border'}`}>
                                {sponsor.status ? sponsor.status.charAt(0).toUpperCase() + sponsor.status.slice(1) : 'Pending'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card View */}
                  <div className="md:hidden space-y-3">
                    {sponsorships.map((sponsor) => (
                      <div key={sponsor.id} className="border border-light-border rounded-xl p-4 bg-light-bg">
                        <div className="flex justify-between items-start gap-2 mb-2">
                          <h4 className="font-bold text-navy-900 text-sm">
                            {getContributionEventTitle(sponsor.event_id)}
                          </h4>
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border
                              ${sponsor.status === 'approved' ? 'bg-success-bg text-success-text border-success-border' :
                              sponsor.status === 'rejected' ? 'bg-error-bg text-error-text border-error-border' :
                                'bg-warning-bg text-warning-text border-warning-border'}`}>
                            {sponsor.status}
                          </span>
                        </div>
                        <div className="flex justify-between items-end">
                          <div className="text-xs text-light-text-muted tabular-nums">
                            {new Date(sponsor.created_at).toLocaleDateString()}
                          </div>
                          <div className="text-xl font-extrabold text-navy-900 tabular-nums">
                            ₹{sponsor.amount}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </motion.div>
        );

      case 'directory':
        return (
          <AlumniDirectory
            currentUserId={localUserData.id}
            onViewProfile={(userId) => {
              console.log('View profile:', userId);
              // TODO: Navigate to member profile view
            }}
          />
        );

      case 'events':
        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 font-heading">Events</h1>
              <p className="text-sm sm:text-base text-light-text-secondary mt-1">
                Stay connected with your alumni network through reunions and gatherings
              </p>
            </div>

            {/* Upcoming Events */}
            <div>
              <h2 className="text-lg font-bold text-navy-900 font-heading mb-4 flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 bg-success rounded-full animate-pulse" />
                Upcoming Events
              </h2>
              {alumniMeetAnnouncement && <div className="mb-6">{alumniMeetAnnouncement}</div>}
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {events.filter(e => new Date(e.date) >= new Date()).map((event) => (
                  <motion.div
                    key={event.id}
                    whileHover={{ y: -2 }}
                    className="bg-white rounded-2xl shadow-card border border-light-border overflow-hidden hover:shadow-card-hover transition-shadow"
                  >
                    <div className="bg-gradient-to-r from-navy-900 to-navy-800 p-5 text-white border-b border-gold/40">
                      <div className="text-3xl font-extrabold font-heading tabular-nums">{new Date(event.date).getDate()}</div>
                      <div className="text-xs font-semibold text-gold-light uppercase tracking-wider mt-0.5">
                        {new Date(event.date).toLocaleString('default', { month: 'long', year: 'numeric' })}
                      </div>
                    </div>
                    <div className="p-5">
                      <h3 className="text-lg font-bold text-navy-900 font-heading mb-2">{event.title}</h3>
                      <p className="text-sm text-light-text-secondary mb-3">{event.description}</p>
                      <div className="flex items-center gap-2 text-xs sm:text-sm text-light-text-secondary mb-4">
                        <svg className="w-4 h-4 text-accent shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        {event.location}
                      </div>

                      {event.registrationStatus === 'approved' && (
                        <div className="mb-4 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-success-bg text-success-text border border-success-border">
                          Registered
                        </div>
                      )}
                      {event.registrationStatus === 'pending' && (
                        <div className="mb-4 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-warning-bg text-warning-text border border-warning-border">
                          Pending Approval
                        </div>
                      )}

                      <button
                        onClick={() => {
                          setSelectedEventId(event.id);
                          setIsEventModalOpen(true);
                        }}
                        className={`w-full py-3 rounded-xl font-bold text-sm transition-all ${event.registrationStatus
                          ? 'bg-light-bg border border-light-border text-navy-900 hover:bg-light-surface'
                          : 'bg-gold-light text-navy-950 hover:bg-gold shadow-sm'
                          }`}
                      >
                        {event.registrationStatus ? 'View Details' : 'Register Now'}
                      </button>
                    </div>
                  </motion.div>
                ))}
                {!alumniMeet && events.filter(e => new Date(e.date) >= new Date()).length === 0 && (
                  <div className="col-span-full bg-white rounded-2xl shadow-card border border-light-border p-8 text-center">
                    <p className="text-light-text-secondary">No upcoming events at this time.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Past Events */}
            <div>
              <h2 className="text-lg font-bold text-navy-900 font-heading mb-4 flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 bg-slate-400 rounded-full" />
                Past Events
              </h2>
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {events.filter(e => new Date(e.date) < new Date()).map((event) => (
                  <motion.div
                    key={event.id}
                    className="bg-white rounded-2xl shadow-card border border-light-border overflow-hidden opacity-85"
                  >
                    <div className="bg-slate-600 p-5 text-white">
                      <div className="text-3xl font-extrabold font-heading tabular-nums">{new Date(event.date).getDate()}</div>
                      <div className="text-xs font-semibold uppercase tracking-wider opacity-90 mt-0.5">
                        {new Date(event.date).toLocaleString('default', { month: 'long', year: 'numeric' })}
                      </div>
                    </div>
                    <div className="p-5">
                      <h3 className="text-lg font-bold text-navy-900 font-heading mb-2">{event.title}</h3>
                      <p className="text-sm text-light-text-secondary mb-3">{event.description}</p>
                      <div className="flex items-center gap-2 text-xs sm:text-sm text-light-text-secondary">
                        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        {event.location}
                      </div>
                      <div className="mt-4 pt-3 text-center text-xs font-semibold text-light-text-muted border-t border-light-border">
                        Event Completed
                      </div>
                    </div>
                  </motion.div>
                ))}
                {events.filter(e => new Date(e.date) < new Date()).length === 0 && (
                  <div className="col-span-full bg-white rounded-2xl shadow-card border border-light-border p-8 text-center">
                    <p className="text-light-text-secondary">No past events to display.</p>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        );

      case 'profile':
        return <ProfilePage userData={localUserData} />;

      case 'privacy':
        return (
          <PrivacySettingsTab
            userData={localUserData}
            onUpdate={(updatedPrivacy) => {
              const newUserData = { ...localUserData, privacy: updatedPrivacy };
              setLocalUserData(newUserData);
              if (onUserDataUpdate) onUserDataUpdate(newUserData);
            }}
          />
        );

      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-light-bg">
      <DashboardNavbar
        userName={localUserData.personal.firstName || 'User'}
        profilePhoto={localUserData.personal.profilePhoto}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLogout={onLogout}
        onHomeClick={onHomeClick}
      />

      <main className="flex-grow pt-24 pb-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto w-full">
          {activeTab === 'dashboard' && !isEditingProfile && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-7"
            >
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold-dark mb-1">
                Member Portal
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 font-heading">Dashboard</h1>
              <p className="text-sm sm:text-base text-light-text-secondary mt-1">
                Welcome back! Here's what's happening with your alumni network.
              </p>
            </motion.div>
          )}
          {renderContent()}
        </div>
      </main>

      <Footer />

      <EventRegistrationModal
        isOpen={isEventModalOpen}
        onClose={() => setIsEventModalOpen(false)}
        userId={localUserData.id}
        alumniId={localUserData.alumniId}
        onSuccess={() => {
          fetchRegistrations(); // Refresh registration data
          // alert('Successfully registered for Alumni Meet 2026!'); // Removed alert as modal shows success
        }}
      />

      {/* Sponsor Modal */}
      <SponsorModal
        isOpen={isSponsorModalOpen}
        onClose={() => setIsSponsorModalOpen(false)}
        userId={localUserData.id}
        eventId={selectedEventId || 'alumni-meet-2026'}
        onSuccess={handleSponsorSuccess}
      />

      {alumniMeet && (
        <DonationPopup event={alumniMeet} page="dashboard" open={isDonationOpen} onOpenChange={setIsDonationOpen} onSubmitted={fetchRegistrations} />
      )}

      {/* Sponsor Promo Popup */}
      <SponsorPromoPopup
        isOpen={showPromoPopup}
        onClose={() => setShowPromoPopup(false)}
        onSponsorClick={() => handleSponsorClick('alumni-meet-2026')}
      />
      <InvoiceModal
        isOpen={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
        invoice={selectedInvoice}
        userName={`${localUserData.personal.firstName} ${localUserData.personal.lastName}`}
        alumniId={localUserData.alumniId || 'N/A'}
      />
    </div>
  );
};

export default Dashboard;
