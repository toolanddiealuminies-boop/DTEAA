import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Users,
  MapPin,
  Building2,
  GraduationCap,
  ChevronRight,
  X,
  Mail,
  Phone,
  Briefcase,
  Shield,
  Filter,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import type { UserData, PrivacySettings } from '../../types';
import { Badge, SkeletonCard } from '../ui';

interface AlumniMember {
  id: string;
  personal: UserData['personal'];
  contact: UserData['contact'];
  experience: UserData['experience'];
  privacy: PrivacySettings;
  status: string;
}

const defaultPrivacy: PrivacySettings = {
  showEmail: true,
  showPhone: false,
  showCompany: false,
  showLocation: false,
};

const calculateProfileCompleteness = (member: AlumniMember): number => {
  let filled = 0;
  const total = 17;

  if (member.personal.firstName) filled++;
  if (member.personal.lastName) filled++;
  if (member.personal.passOutYear) filled++;
  if (member.personal.dob) filled++;
  if (member.personal.bloodGroup) filled++;
  if (member.personal.highestQualification) filled++;
  if (member.personal.email) filled++;
  if (member.personal.profilePhoto) filled++;
  if (member.personal.specialization) filled++;
  if (member.personal.altEmail) filled++;
  if (member.contact.mobile) filled++;
  if (member.contact.presentAddress?.city) filled++;
  if (member.contact.presentAddress?.state) filled++;
  if (member.contact.presentAddress?.country) filled++;
  if (member.contact.presentAddress?.pincode) filled++;
  if (member.contact.telephone) filled++;
  if (member.experience.employee.length > 0 || member.experience.entrepreneur.length > 0) filled++;

  return Math.round((filled / total) * 100);
};

const getCompletenessLabel = (percentage: number): { label: string; color: string } => {
  if (percentage === 100) return { label: 'Complete profile', color: 'text-success-text' };
  if (percentage >= 70) return { label: 'Good profile', color: 'text-accent' };
  if (percentage >= 50) return { label: 'In progress', color: 'text-warning-text' };
  return { label: 'Basic profile', color: 'text-light-text-muted' };
};

const getCurrentCompany = (member: AlumniMember): { company: string; designation: string } | null => {
  const currentJob = member.experience.employee.find((e) => e.isCurrentEmployer);
  if (currentJob) {
    return { company: currentJob.companyName, designation: currentJob.designation };
  }
  if (member.experience.employee.length > 0) {
    const latest = member.experience.employee[member.experience.employee.length - 1];
    return { company: latest.companyName, designation: latest.designation };
  }
  if (member.experience.entrepreneur.length > 0) {
    const latest = member.experience.entrepreneur[member.experience.entrepreneur.length - 1];
    return { company: latest.companyName, designation: 'Entrepreneur' };
  }
  return null;
};

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  if (status === 'verified') return <Badge variant="success" dot>Verified</Badge>;
  if (status === 'rejected') return <Badge variant="error" dot>Rejected</Badge>;
  return <Badge variant="warning" dot>Pending</Badge>;
};

const AlumniCard: React.FC<{ member: AlumniMember; onViewProfile: (id: string) => void }> = ({
  member,
  onViewProfile,
}) => {
  const privacy = member.privacy || defaultPrivacy;
  const completeness = calculateProfileCompleteness(member);
  const { label: completenessLabel, color: completenessColor } = getCompletenessLabel(completeness);
  const currentCompany = getCurrentCompany(member);
  const location =
    member.contact.presentAddress?.city && member.contact.presentAddress?.country
      ? `${member.contact.presentAddress.city}, ${member.contact.presentAddress.country}`
      : null;

  const initials = `${member.personal.firstName?.[0] || ''}${member.personal.lastName?.[0] || ''}`.toUpperCase();
  const avatarBg = useMemo(() => {
    const colors = ['bg-navy-900', 'bg-navy-700', 'bg-accent', 'bg-slate-700', 'bg-navy-800'];
    return colors[member.id.charCodeAt(0) % colors.length];
  }, [member.id]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      className="group bg-white rounded-2xl border border-light-border p-5 shadow-card hover:shadow-card-hover hover:-translate-y-0.5 hover:border-navy-900/20 transition-all duration-200 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-start gap-4">
          {member.personal.profilePhoto ? (
            <div className="relative shrink-0">
              <img
                src={member.personal.profilePhoto}
                alt={`${member.personal.firstName} ${member.personal.lastName}`}
                className="w-14 h-14 rounded-full object-cover ring-2 ring-gold/40"
              />
              {member.status === 'verified' && (
                <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-success border-2 border-white rounded-full" />
              )}
            </div>
          ) : (
            <div className="relative shrink-0">
              <div
                className={`w-14 h-14 rounded-full ${avatarBg} ring-2 ring-gold/30 flex items-center justify-center text-gold-light font-bold text-lg font-heading`}
              >
                {initials || 'A'}
              </div>
              {member.status === 'verified' && (
                <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-success border-2 border-white rounded-full" />
              )}
            </div>
          )}

          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-navy-900 font-heading truncate text-base">
              {member.personal.firstName} {member.personal.lastName}
            </h3>

            {privacy.showCompany && currentCompany && (
              <p className="text-xs sm:text-sm text-light-text-secondary flex items-center gap-1.5 mt-1">
                <Building2 className="w-3.5 h-3.5 text-gold-dark flex-shrink-0" />
                <span className="truncate">
                  <span className="text-navy-900 font-semibold">{currentCompany.designation}</span>
                  {currentCompany.company && <span> at {currentCompany.company}</span>}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-2 text-xs sm:text-sm text-light-text-secondary">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-accent flex-shrink-0" />
            <span>Batch of {member.personal.passOutYear || '—'}</span>
          </div>

          {privacy.showLocation && location && (
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-gold-dark flex-shrink-0" />
              <span className="truncate">{location}</span>
            </div>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-light-border/80 flex items-center justify-between gap-2">
          <p className={`text-xs font-semibold ${completenessColor}`}>{completenessLabel}</p>
          <StatusBadge status={member.status} />
        </div>
      </div>

      <button
        type="button"
        onClick={() => onViewProfile(member.id)}
        className="mt-4 w-full py-2.5 px-4 bg-light-bg border border-light-border rounded-xl text-sm font-semibold text-navy-900 hover:bg-navy-900 hover:text-white hover:border-navy-900 transition-all flex items-center justify-center gap-1.5"
      >
        <span>View Profile</span>
        <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
      </button>
    </motion.div>
  );
};

interface AlumniDirectoryProps {
  currentUserId: string;
  onViewProfile: (userId: string) => void;
}

const AlumniDirectory: React.FC<AlumniDirectoryProps> = ({ currentUserId }) => {
  const [members, setMembers] = useState<AlumniMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState('all');
  const [selectedMember, setSelectedMember] = useState<AlumniMember | null>(null);

  useEffect(() => {
    fetchMembers();
  }, []);

  const fetchMembers = async () => {
    setLoading(true);
    try {
      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('id, alumni_id, profile_photo, status');

      if (profileError) {
        console.error('Error fetching profiles:', profileError);
        setMembers([]);
        return;
      }

      if (!profiles || profiles.length === 0) {
        setMembers([]);
        return;
      }

      const userIds = profiles.map((p) => p.id);

      const [personalRes, contactRes, employeeRes, entrepreneurRes, openToWorkRes, privacyRes] = await Promise.all([
        supabase.from('personal_details').select('*').in('user_id', userIds),
        supabase.from('contact_details').select('*').in('user_id', userIds),
        supabase.from('employee_experiences').select('*').in('user_id', userIds),
        supabase.from('entrepreneur_experiences').select('*').in('user_id', userIds),
        supabase.from('open_to_work_details').select('*').in('user_id', userIds),
        supabase.from('privacy_settings').select('*').in('user_id', userIds),
      ]);

      const personalMap = new Map((personalRes.data || []).map((p) => [p.user_id, p]));
      const contactMap = new Map((contactRes.data || []).map((c) => [c.user_id, c]));
      const privacyMap = new Map((privacyRes.data || []).map((p) => [p.user_id, p]));
      const openToWorkMap = new Map((openToWorkRes.data || []).map((o) => [o.user_id, o]));

      const employeeMap = new Map<string, any[]>();
      (employeeRes.data || []).forEach((e) => {
        if (!employeeMap.has(e.user_id)) employeeMap.set(e.user_id, []);
        employeeMap.get(e.user_id)!.push(e);
      });
      const entrepreneurMap = new Map<string, any[]>();
      (entrepreneurRes.data || []).forEach((e) => {
        if (!entrepreneurMap.has(e.user_id)) entrepreneurMap.set(e.user_id, []);
        entrepreneurMap.get(e.user_id)!.push(e);
      });

      const membersData = profiles.map((profile) => {
        const personal = personalMap.get(profile.id);
        const contact = contactMap.get(profile.id);
        const privacy = privacyMap.get(profile.id);
        const openToWork = openToWorkMap.get(profile.id);
        const employees = employeeMap.get(profile.id) || [];
        const entrepreneurs = entrepreneurMap.get(profile.id) || [];

        return {
          id: profile.id,
          status: profile.status,
          personal: {
            firstName: personal?.first_name || '',
            lastName: personal?.last_name || '',
            passOutYear: personal?.pass_out_year || '',
            dob: personal?.dob || '',
            bloodGroup: personal?.blood_group || '',
            email: personal?.email || '',
            altEmail: personal?.alt_email || '',
            highestQualification: personal?.highest_qualification || '',
            specialization: personal?.specialization || '',
            profilePhoto: profile.profile_photo || '',
          },
          contact: {
            presentAddress: {
              city: contact?.present_city || '',
              state: contact?.present_state || '',
              pincode: contact?.present_pincode || '',
              country: contact?.present_country || '',
            },
            permanentAddress: {
              city: contact?.permanent_city || '',
              state: contact?.permanent_state || '',
              pincode: contact?.permanent_pincode || '',
              country: contact?.permanent_country || '',
            },
            sameAsPresentAddress: contact?.same_as_present_address || false,
            mobile: contact?.mobile || '',
            telephone: contact?.telephone || '',
          },
          experience: {
            employee: employees.map((e: any) => ({
              id: e.id,
              companyName: e.company_name || '',
              designation: e.designation || '',
              startDate: e.start_date || '',
              endDate: e.end_date || '',
              isCurrentEmployer: e.is_current_employer || false,
              city: e.city || '',
              state: e.state || '',
              country: e.country || '',
            })),
            entrepreneur: entrepreneurs.map((e: any) => ({
              id: e.id,
              companyName: e.company_name || '',
              natureOfBusiness: e.nature_of_business || '',
              city: e.city || '',
              state: e.state || '',
              country: e.country || '',
            })),
            isOpenToWork: openToWork?.is_open_to_work || false,
            openToWorkDetails: {
              technicalSkills: openToWork?.technical_skills || '',
              certifications: openToWork?.certifications || '',
              softSkills: openToWork?.soft_skills || '',
              other: openToWork?.other || '',
            },
          },
          privacy: {
            showEmail: privacy?.show_email ?? true,
            showPhone: privacy?.show_phone ?? false,
            showCompany: privacy?.show_company ?? false,
            showLocation: privacy?.show_location ?? false,
          },
        };
      });

      const otherMembers = membersData.filter((m) => m.id !== currentUserId);
      setMembers(otherMembers.length > 0 ? otherMembers : membersData);
    } catch (err) {
      console.error('Fetch error:', err);
      setMembers([]);
    } finally {
      setLoading(false);
    }
  };

  const batchYears = useMemo(() => {
    const years = Array.from(
      new Set(members.map((m) => m.personal.passOutYear).filter((y): y is string => Boolean(y)))
    );
    return years.sort((a, b) => Number(b) - Number(a));
  }, [members]);

  const filteredMembers = useMemo(() => {
    return members.filter((member) => {
      if (batchFilter !== 'all' && member.personal.passOutYear !== batchFilter) {
        return false;
      }
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const fullName = `${member.personal.firstName} ${member.personal.lastName}`.toLowerCase();
        const company = getCurrentCompany(member)?.company?.toLowerCase() || '';
        const year = (member.personal.passOutYear || '').toLowerCase();
        if (!fullName.includes(query) && !company.includes(query) && !year.includes(query)) {
          return false;
        }
      }
      return true;
    });
  }, [members, searchQuery, batchFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-navy-900 text-gold-light flex items-center justify-center shadow-sm shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold text-navy-900 font-heading">Alumni Directory</h1>
              <Badge variant="gold">{members.length} members</Badge>
            </div>
            <p className="text-sm text-light-text-secondary">
              Find and connect with fellow members of the Dindigul Tool Engineering Alumni Association
            </p>
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-light-border p-4 shadow-card flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-light-text-muted" />
          <input
            type="text"
            placeholder="Search alumni by name, company, or batch year..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-light-bg border border-light-border rounded-xl text-sm text-navy-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-all"
          />
        </div>

        <div className="relative sm:w-48 shrink-0">
          <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-light-text-muted pointer-events-none" />
          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            aria-label="Filter by batch year"
            className="w-full pl-9 pr-4 py-2.5 bg-light-bg border border-light-border rounded-xl text-sm font-medium text-navy-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-all"
          >
            <option value="all">All Batches</option>
            {batchYears.map((year) => (
              <option key={year} value={year}>
                Batch of {year}
              </option>
            ))}
          </select>
        </div>

        {(searchQuery || batchFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setBatchFilter('all');
            }}
            className="px-4 py-2.5 rounded-xl border border-light-border text-sm font-semibold text-light-text-secondary hover:bg-light-surface hover:text-navy-900 transition-colors shrink-0"
          >
            Clear
          </button>
        )}
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs sm:text-sm text-light-text-muted font-medium">
        <span>
          Showing <strong className="text-navy-900 tabular-nums">{filteredMembers.length}</strong>{' '}
          {filteredMembers.length === 1 ? 'alumnus' : 'alumni'}
        </span>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-light-border p-12 text-center shadow-card">
          <div className="w-16 h-16 rounded-2xl bg-light-surface flex items-center justify-center mx-auto mb-4 text-navy-600">
            <Users className="w-8 h-8" />
          </div>
          <h3 className="font-bold text-navy-900 font-heading text-lg mb-1">No alumni found</h3>
          <p className="text-sm text-light-text-secondary max-w-sm mx-auto">
            {searchQuery || batchFilter !== 'all'
              ? 'Try adjusting your search query or batch filter.'
              : 'No alumni found yet. Be the first to invite your batchmates!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <AnimatePresence mode="popLayout">
            {filteredMembers.map((member) => (
              <AlumniCard
                key={member.id}
                member={member}
                onViewProfile={(id) => {
                  const m = members.find((mem) => mem.id === id);
                  if (m) setSelectedMember(m);
                }}
              />
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Profile Detail Modal */}
      <AnimatePresence>
        {selectedMember && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedMember(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl w-full max-w-2xl max-h-[88vh] overflow-y-auto shadow-2xl border border-light-border"
            >
              <div className="sticky top-0 bg-gradient-to-r from-navy-900 to-navy-800 text-white px-6 py-4 flex items-center justify-between z-10 border-b border-gold/40">
                <h2 className="text-lg font-bold font-heading">Alumni Profile</h2>
                <button
                  type="button"
                  onClick={() => setSelectedMember(null)}
                  aria-label="Close profile modal"
                  className="p-2 hover:bg-white/10 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-6">
                {/* Header */}
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 text-center sm:text-left">
                  {selectedMember.personal.profilePhoto ? (
                    <img
                      src={selectedMember.personal.profilePhoto}
                      alt={`${selectedMember.personal.firstName} ${selectedMember.personal.lastName}`}
                      className="w-20 h-20 rounded-full object-cover ring-4 ring-gold/40 shadow-md"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-gradient-to-br from-navy-900 to-navy-700 flex items-center justify-center text-gold-light font-extrabold text-2xl shadow-md ring-4 ring-gold/30 font-heading">
                      {(selectedMember.personal.firstName?.[0] || '') +
                        (selectedMember.personal.lastName?.[0] || '')}
                    </div>
                  )}
                  <div>
                    <h3 className="text-xl font-extrabold text-navy-900 font-heading">
                      {selectedMember.personal.firstName} {selectedMember.personal.lastName}
                    </h3>
                    <div className="flex items-center justify-center sm:justify-start gap-1.5 mt-1 text-sm text-light-text-secondary">
                      <GraduationCap className="w-4 h-4 text-accent" />
                      <span>Batch of {selectedMember.personal.passOutYear || '—'}</span>
                    </div>
                    <div className="mt-2">
                      <StatusBadge status={selectedMember.status} />
                    </div>
                  </div>
                </div>

                {/* Contact Info - Privacy Aware */}
                <div className="bg-light-bg border border-light-border rounded-2xl p-5 space-y-3">
                  <h4 className="font-bold text-sm text-navy-900 flex items-center gap-2 font-heading">
                    <Shield className="w-4 h-4 text-accent" />
                    Contact Information
                  </h4>

                  {selectedMember.privacy.showEmail && selectedMember.personal.email && (
                    <div className="flex items-center gap-2.5 text-sm">
                      <Mail className="w-4 h-4 text-light-text-muted" />
                      <span className="text-navy-900 font-medium break-all">{selectedMember.personal.email}</span>
                    </div>
                  )}

                  {selectedMember.privacy.showPhone && selectedMember.contact.mobile && (
                    <div className="flex items-center gap-2.5 text-sm">
                      <Phone className="w-4 h-4 text-light-text-muted" />
                      <span className="text-navy-900 font-medium tabular-nums">{selectedMember.contact.mobile}</span>
                    </div>
                  )}

                  {selectedMember.privacy.showLocation && selectedMember.contact.presentAddress?.city && (
                    <div className="flex items-center gap-2.5 text-sm">
                      <MapPin className="w-4 h-4 text-light-text-muted" />
                      <span className="text-navy-900 font-medium">
                        {[
                          selectedMember.contact.presentAddress.city,
                          selectedMember.contact.presentAddress.state,
                          selectedMember.contact.presentAddress.country,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </div>
                  )}

                  {!selectedMember.privacy.showEmail &&
                    !selectedMember.privacy.showPhone &&
                    !selectedMember.privacy.showLocation && (
                      <p className="text-sm text-light-text-muted italic">
                        This member has chosen to keep their contact details private.
                      </p>
                    )}
                </div>

                {/* Professional Experience */}
                {selectedMember.privacy.showCompany && (
                  <div className="space-y-3">
                    <h4 className="font-bold text-sm text-navy-900 flex items-center gap-2 font-heading">
                      <Briefcase className="w-4 h-4 text-accent" />
                      Professional Experience
                    </h4>

                    {selectedMember.experience.employee.length > 0 && (
                      <div className="space-y-2.5">
                        {selectedMember.experience.employee.map((exp) => (
                          <div
                            key={exp.id}
                            className="p-3.5 border-l-4 border-navy-900 bg-light-bg rounded-r-xl border border-l-0 border-light-border"
                          >
                            <p className="font-bold text-sm text-navy-900">
                              {exp.designation} {exp.companyName && `at ${exp.companyName}`}
                            </p>
                            <p className="text-xs text-light-text-muted mt-0.5">
                              {exp.startDate || ''} - {exp.isCurrentEmployer ? 'Present' : exp.endDate || ''}
                            </p>
                            {(exp.city || exp.country) && (
                              <p className="text-xs text-light-text-secondary mt-0.5">
                                {[exp.city, exp.state, exp.country].filter(Boolean).join(', ')}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedMember.experience.entrepreneur.length > 0 && (
                      <div className="space-y-2.5">
                        <p className="text-xs font-bold uppercase tracking-wider text-gold-dark">Businesses</p>
                        {selectedMember.experience.entrepreneur.map((exp) => (
                          <div
                            key={exp.id}
                            className="p-3.5 border-l-4 border-gold bg-gold-soft/40 rounded-r-xl border border-l-0 border-gold/30"
                          >
                            <p className="font-bold text-sm text-navy-900">{exp.companyName}</p>
                            {exp.natureOfBusiness && (
                              <p className="text-xs text-light-text-secondary mt-0.5">{exp.natureOfBusiness}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedMember.experience.employee.length === 0 &&
                      selectedMember.experience.entrepreneur.length === 0 && (
                        <p className="text-sm text-light-text-muted italic">No professional experience listed.</p>
                      )}
                  </div>
                )}

                {selectedMember.personal.highestQualification && (
                  <div className="pt-4 border-t border-light-border">
                    <h4 className="font-bold text-sm text-navy-900 mb-1.5 font-heading">Education</h4>
                    <p className="text-sm text-light-text-secondary">
                      {selectedMember.personal.highestQualification}
                      {selectedMember.personal.specialization && ` — ${selectedMember.personal.specialization}`}
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AlumniDirectory;
