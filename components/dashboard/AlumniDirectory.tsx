import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Users, MapPin, Building2, GraduationCap, ChevronRight, X, Mail, Phone, Briefcase, Shield } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import type { UserData, PrivacySettings } from '../../types';

interface DirectoryRpcRow {
  id: string;
  alumni_id: string | null;
  status: string;
  profile_photo: string | null;
  first_name: string | null;
  last_name: string | null;
  pass_out_year: string | null;
  highest_qualification: string | null;
  specialization: string | null;
  email: string | null;
  mobile: string | null;
  present_city: string | null;
  present_state: string | null;
  present_country: string | null;
  employee_experiences: UserData['experience']['employee'] | null;
  entrepreneur_experiences: UserData['experience']['entrepreneur'] | null;
  is_open_to_work: boolean | null;
  open_to_work_details: UserData['experience']['openToWorkDetails'] | null;
  show_email: boolean | null;
  show_phone: boolean | null;
  show_company: boolean | null;
  show_location: boolean | null;
  profile_completeness: number | null;
}

interface AlumniMember {
  id: string;
  personal: UserData['personal'];
  contact: UserData['contact'];
  experience: UserData['experience'];
  privacy: PrivacySettings;
  status: string;
  profileCompleteness: number;
}


const defaultPrivacy: PrivacySettings = {
  showEmail: false,
  showPhone: false,
  showCompany: false,
  showLocation: false,
};

const getCompletenessLabel = (percentage: number): { label: string; color: string } => {
  if (percentage === 100) return { label: 'Complete profile', color: 'text-green-600' };
  if (percentage >= 70) return { label: 'Good profile', color: 'text-green-600' };
  if (percentage >= 50) return { label: 'Incomplete profile', color: 'text-yellow-600' };
  return { label: 'Complete profile', color: 'text-orange-500' };
};

const getCurrentCompany = (member: AlumniMember): { company: string; designation: string } | null => {
  const currentJob = member.experience.employee.find(e => e.isCurrentEmployer);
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
  const config = {
    verified: { label: 'Verified', bg: 'bg-green-100 text-green-700 border-green-200' },
    pending: { label: 'Pending', bg: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
    rejected: { label: 'Rejected', bg: 'bg-red-100 text-red-700 border-red-200' },
  };
  const c = config[status as keyof typeof config] || config.pending;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${c.bg}`}>
      {c.label}
    </span>
  );
};

const AlumniCard: React.FC<{ member: AlumniMember; onViewProfile: (id: string) => void }> = ({ member, onViewProfile }) => {
  const privacy = member.privacy || defaultPrivacy;
  const completeness = member.profileCompleteness;
  const { label: completenessLabel, color: completenessColor } = getCompletenessLabel(completeness);
  const currentCompany = getCurrentCompany(member);
  const location = member.contact.presentAddress?.city && member.contact.presentAddress?.country
    ? `${member.contact.presentAddress.city}, ${member.contact.presentAddress.country}`
    : null;

  const initials = `${member.personal.firstName?.[0] || ''}${member.personal.lastName?.[0] || ''}`.toUpperCase();
  const randomColor = useMemo(() => {
    const colors = ['bg-primary', 'bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-orange-500', 'bg-pink-500'];
    return colors[member.id.charCodeAt(0) % colors.length];
  }, [member.id]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-xl border border-light-border p-5 hover:shadow-md transition-shadow"
    >
      <div className="flex items-start gap-4">
        {member.personal.profilePhoto ? (
          <div className="relative">
            <img
              src={member.personal.profilePhoto}
              alt={`${member.personal.firstName} ${member.personal.lastName}`}
              className="w-14 h-14 rounded-full object-cover border-2 border-light-border"
            />
            <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full"></span>
          </div>
        ) : (
          <div className="relative">
            <div className={`w-14 h-14 rounded-full ${randomColor} flex items-center justify-center text-white font-bold text-lg`}>
              {initials}
            </div>
            <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full"></span>
          </div>
        )}
        
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-light-text-primary truncate">
            {member.personal.firstName} {member.personal.lastName}
          </h3>
          
          {privacy.showCompany && currentCompany && (
            <p className="text-sm text-light-text-secondary flex items-center gap-1 mt-0.5">
              <Building2 className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">
                <span className="text-primary font-medium">{currentCompany.designation}</span>
                {currentCompany.company && <span> at {currentCompany.company}</span>}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2 text-sm text-light-text-secondary">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-primary flex-shrink-0" />
          <span>Batch of {member.personal.passOutYear}</span>
        </div>
        
        {privacy.showLocation && location && (
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-primary flex-shrink-0" />
            <span>{location}</span>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className={`text-sm font-medium ${completenessColor}`}>
          {completenessLabel}
        </p>
        <div className="flex items-center gap-1.5">
          {member.experience.isOpenToWork && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-emerald-50 text-emerald-700 border-emerald-200">
              <Briefcase className="w-3 h-3" />
              Open to Work
            </span>
          )}
          <StatusBadge status={member.status} />
        </div>
      </div>

      <button
        onClick={() => onViewProfile(member.id)}
        className="mt-4 w-full py-2.5 px-4 border border-light-border rounded-lg text-sm font-medium text-light-text-primary hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
      >
        View Profile
        <ChevronRight className="w-4 h-4" />
      </button>
    </motion.div>
  );
};


interface AlumniDirectoryProps {
  currentUserId: string;
  onViewProfile: (userId: string) => void;
}

const AlumniDirectory: React.FC<AlumniDirectoryProps> = ({ currentUserId, onViewProfile }) => {
  const [members, setMembers] = useState<AlumniMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<AlumniMember | null>(null);

  useEffect(() => {
    fetchMembers();
  }, []);

  const fetchMembers = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const { data: directoryRows, error: directoryError } = await supabase.rpc(
        'get_verified_alumni_directory'
      );

      if (directoryError) {
        console.error('Error fetching verified alumni directory:', directoryError);
        setMembers([]);
        setErrorMessage('Unable to load the alumni directory right now. Please try again.');
        return;
      }

      const rows = (directoryRows || []) as DirectoryRpcRow[];
      if (rows.length === 0) {
        setMembers([]);
        return;
      }

      const membersData: AlumniMember[] = rows.map(row => {
        const showEmail = Boolean(row.show_email);
        const showPhone = Boolean(row.show_phone);
        const showCompany = Boolean(row.show_company);
        const showLocation = Boolean(row.show_location);
        const isOpenToWork = Boolean(row.is_open_to_work);
        const employees = showCompany && Array.isArray(row.employee_experiences)
          ? row.employee_experiences
          : [];
        const entrepreneurs = showCompany && Array.isArray(row.entrepreneur_experiences)
          ? row.entrepreneur_experiences
          : [];
        const openToWorkDetails = isOpenToWork && row.open_to_work_details
          ? row.open_to_work_details
          : {
              technicalSkills: '',
              certifications: '',
              softSkills: '',
              other: '',
            };

        return {
          id: row.id,
          status: row.status,
          profileCompleteness: typeof row.profile_completeness === 'number' ? row.profile_completeness : 0,
          personal: {
            firstName: row.first_name || '',
            lastName: row.last_name || '',
            passOutYear: row.pass_out_year || '',
            dob: '',
            bloodGroup: '',
            email: showEmail ? (row.email || '') : '',
            altEmail: '',
            highestQualification: row.highest_qualification || '',
            specialization: row.specialization || '',
            profilePhoto: row.profile_photo || '',
          },
          contact: {
            presentAddress: {
              city: showLocation ? (row.present_city || '') : '',
              state: showLocation ? (row.present_state || '') : '',
              pincode: '',
              country: showLocation ? (row.present_country || '') : '',
            },
            permanentAddress: {
              city: '',
              state: '',
              pincode: '',
              country: '',
            },
            sameAsPresentAddress: false,
            mobile: showPhone ? (row.mobile || '') : '',
            telephone: '',
          },
          experience: {
            employee: employees.map(e => ({
              id: e.id,
              companyName: e.companyName || '',
              designation: e.designation || '',
              startDate: e.startDate || '',
              endDate: e.endDate || '',
              isCurrentEmployer: Boolean(e.isCurrentEmployer),
              city: showLocation ? (e.city || '') : '',
              state: showLocation ? (e.state || '') : '',
              country: showLocation ? (e.country || '') : '',
            })),
            entrepreneur: entrepreneurs.map(e => ({
              id: e.id,
              companyName: e.companyName || '',
              natureOfBusiness: e.natureOfBusiness || '',
              city: showLocation ? (e.city || '') : '',
              state: showLocation ? (e.state || '') : '',
              country: showLocation ? (e.country || '') : '',
            })),
            isOpenToWork,
            openToWorkDetails: {
              technicalSkills: openToWorkDetails.technicalSkills || '',
              certifications: openToWorkDetails.certifications || '',
              softSkills: openToWorkDetails.softSkills || '',
              other: openToWorkDetails.other || '',
            },
          },
          privacy: {
            showEmail,
            showPhone,
            showCompany,
            showLocation,
          },
        };
      });

      // Filter out current user from display (but keep for testing if alone)
      const otherMembers = membersData.filter(m => m.id !== currentUserId);
      
      // If no other members, show current user's profile as demo
      setMembers(otherMembers.length > 0 ? otherMembers : membersData);
    } catch (err) {
      console.error('Fetch error:', err);
      setMembers([]);
      setErrorMessage('Unable to load the alumni directory right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  
  const filteredMembers = useMemo(() => {
    return members.filter(member => {
      // Search query
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const fullName = `${member.personal.firstName} ${member.personal.lastName}`.toLowerCase();
        const passOutYear = (member.personal.passOutYear || '').toLowerCase();
        const current = member.privacy.showCompany ? getCurrentCompany(member) : null;
        const company = current?.company?.toLowerCase() || '';
        const designation = current?.designation?.toLowerCase() || '';
        if (
          !fullName.includes(query) &&
          !passOutYear.includes(query) &&
          !company.includes(query) &&
          !designation.includes(query)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [members, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
          <Users className="w-5 h-5 text-primary" />
        </div>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-light-text-primary">Alumni Directory</h1>
            <span className="px-2.5 py-0.5 bg-primary/10 text-primary text-sm font-medium rounded-full">
              {members.length} members
            </span>
          </div>
          <p className="text-sm text-light-text-secondary">
            Find and connect with fellow alumni from your institution
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-light-text-secondary" />
        <input
          type="text"
          placeholder="Search alumni..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-3 bg-white border border-light-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      {/* Content */}
      <div>
        {/* Results count */}
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-4 h-4 text-light-text-secondary" />
          <span className="text-sm text-light-text-secondary">
            {filteredMembers.length}+ alumni
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="bg-white rounded-xl border border-light-border p-5 animate-pulse">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-full bg-gray-200"></div>
                  <div className="flex-1">
                    <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                    <div className="h-3 bg-gray-200 rounded w-1/2"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : errorMessage ? (
          <div className="bg-white rounded-xl border border-red-200 p-8 text-center">
            <Shield className="w-12 h-12 text-red-400 mx-auto mb-3" />
            <h3 className="font-semibold text-light-text-primary mb-1">Could not load directory</h3>
            <p className="text-sm text-light-text-secondary mb-4">{errorMessage}</p>
            <button
              onClick={fetchMembers}
              className="px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary-hover transition-colors"
            >
              Retry
            </button>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="bg-white rounded-xl border border-light-border p-8 text-center">
            <Users className="w-12 h-12 text-light-text-secondary mx-auto mb-3" />
            <h3 className="font-semibold text-light-text-primary mb-1">No alumni found</h3>
            <p className="text-sm text-light-text-secondary">
              {searchQuery ? 'Try adjusting your search' : 'No alumni found yet. Be the first to invite your batchmates!'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AnimatePresence>
              {filteredMembers.map(member => (
                <AlumniCard
                  key={member.id}
                  member={member}
                  onViewProfile={(id) => {
                    const m = members.find(mem => mem.id === id);
                    if (m) setSelectedMember(m);
                  }}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Profile View Modal */}
      {selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl border border-light-border"
          >
            <div className="sticky top-0 bg-white border-b border-light-border p-4 flex items-center justify-between z-10">
              <h2 className="text-lg font-bold text-light-text-primary">Alumni Profile</h2>
              <button
                onClick={() => setSelectedMember(null)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Header */}
              <div className="flex items-center gap-4">
                {selectedMember.personal.profilePhoto ? (
                  <img
                    src={selectedMember.personal.profilePhoto}
                    alt={`${selectedMember.personal.firstName} ${selectedMember.personal.lastName}`}
                    className="w-20 h-20 rounded-full object-cover border-4 border-primary shadow-lg"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-gradient-to-br from-primary to-primary-hover flex items-center justify-center text-white font-bold text-2xl shadow-lg">
                    {(selectedMember.personal.firstName?.[0] || '') + (selectedMember.personal.lastName?.[0] || '')}
                  </div>
                )}
                <div>
                  <h3 className="text-xl font-bold text-light-text-primary">
                    {selectedMember.personal.firstName} {selectedMember.personal.lastName}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <GraduationCap className="w-4 h-4 text-primary" />
                    <span className="text-sm text-light-text-secondary">Batch of {selectedMember.personal.passOutYear}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge status={selectedMember.status} />
                    {selectedMember.experience.isOpenToWork && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border bg-emerald-50 text-emerald-700 border-emerald-200">
                        <Briefcase className="w-3 h-3" />
                        Open to Work
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Contact Info - Privacy Aware */}
              <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                <h4 className="font-semibold text-light-text-primary flex items-center gap-2">
                  <Shield className="w-4 h-4 text-primary" />
                  Contact Information
                </h4>

                {selectedMember.privacy.showEmail && selectedMember.personal.email && (
                  <div className="flex items-center gap-2 text-sm">
                    <Mail className="w-4 h-4 text-gray-400" />
                    <span className="text-light-text-secondary">{selectedMember.personal.email}</span>
                  </div>
                )}

                {selectedMember.privacy.showPhone && selectedMember.contact.mobile && (
                  <div className="flex items-center gap-2 text-sm">
                    <Phone className="w-4 h-4 text-gray-400" />
                    <span className="text-light-text-secondary">{selectedMember.contact.mobile}</span>
                  </div>
                )}

                {selectedMember.privacy.showLocation && selectedMember.contact.presentAddress?.city && (
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="w-4 h-4 text-gray-400" />
                    <span className="text-light-text-secondary">
                      {[selectedMember.contact.presentAddress.city, selectedMember.contact.presentAddress.state, selectedMember.contact.presentAddress.country].filter(Boolean).join(', ')}
                    </span>
                  </div>
                )}

                {!selectedMember.privacy.showEmail && !selectedMember.privacy.showPhone && !selectedMember.privacy.showLocation && (
                  <p className="text-sm text-gray-400 italic">This user has chosen to keep their contact details private.</p>
                )}
              </div>

              {/* Professional Experience - Privacy Aware */}
              {selectedMember.privacy.showCompany && (
                <div className="space-y-3">
                  <h4 className="font-semibold text-light-text-primary flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-primary" />
                    Professional Experience
                  </h4>

                  {selectedMember.experience.employee.length > 0 && (
                    <div className="space-y-2">
                      {selectedMember.experience.employee.map((exp) => (
                        <div key={exp.id} className="p-3 border-l-4 border-primary bg-primary/5 rounded-r-lg">
                          <p className="font-medium text-light-text-primary">
                            {exp.designation} {exp.companyName && `at ${exp.companyName}`}
                          </p>
                          <p className="text-xs text-light-text-secondary">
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
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-light-text-secondary">Businesses</p>
                      {selectedMember.experience.entrepreneur.map((exp) => (
                        <div key={exp.id} className="p-3 border-l-4 border-green-500 bg-green-50 rounded-r-lg">
                          <p className="font-medium text-light-text-primary">{exp.companyName}</p>
                          {exp.natureOfBusiness && <p className="text-xs text-light-text-secondary">{exp.natureOfBusiness}</p>}
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedMember.experience.employee.length === 0 && selectedMember.experience.entrepreneur.length === 0 && (
                    <p className="text-sm text-gray-400 italic">No professional experience listed.</p>
                  )}
                </div>
              )}

              {/* Open to Work - Opt-In Only */}
              {selectedMember.experience.isOpenToWork && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-2">
                  <h4 className="font-semibold text-emerald-900 flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-emerald-700" />
                    Open to Work
                  </h4>
                  {selectedMember.experience.openToWorkDetails?.technicalSkills && (
                    <p className="text-sm text-emerald-900">
                      <span className="font-medium">Technical Skills:</span> {selectedMember.experience.openToWorkDetails.technicalSkills}
                    </p>
                  )}
                  {selectedMember.experience.openToWorkDetails?.certifications && (
                    <p className="text-sm text-emerald-900">
                      <span className="font-medium">Certifications:</span> {selectedMember.experience.openToWorkDetails.certifications}
                    </p>
                  )}
                  {selectedMember.experience.openToWorkDetails?.softSkills && (
                    <p className="text-sm text-emerald-900">
                      <span className="font-medium">Soft Skills:</span> {selectedMember.experience.openToWorkDetails.softSkills}
                    </p>
                  )}
                  {selectedMember.experience.openToWorkDetails?.other && (
                    <p className="text-sm text-emerald-900">
                      <span className="font-medium">Other:</span> {selectedMember.experience.openToWorkDetails.other}
                    </p>
                  )}
                </div>
              )}

              {/* Qualifications */}
              {selectedMember.personal.highestQualification && (
                <div>
                  <h4 className="font-semibold text-light-text-primary mb-2">Education</h4>
                  <p className="text-sm text-light-text-secondary">
                    {selectedMember.personal.highestQualification}
                    {selectedMember.personal.specialization && ` - ${selectedMember.personal.specialization}`}
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default AlumniDirectory;
