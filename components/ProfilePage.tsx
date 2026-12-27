import React from 'react';
import { CheckCircle2, Clock, Mail, MapPin, Briefcase, User as UserIcon } from 'lucide-react';
import type { UserData } from '../types';
import IdCard from './IdCard';
import { Badge } from './ui';

interface ProfilePageProps {
  userData: UserData;
}

const DetailItem: React.FC<{ label: string; value?: string | null }> = ({ label, value }) => {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wider text-light-text-muted mb-1">{label}</p>
      <p className="text-sm font-semibold text-navy-900 break-words whitespace-pre-wrap">{value}</p>
    </div>
  );
};

const ProfilePage: React.FC<ProfilePageProps> = ({ userData }) => {
  const isPending = userData.status === 'pending';
  const isVerified = userData.status === 'verified';

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Status Banner + ID Card */}
      {isVerified ? (
        <div className="bg-white rounded-3xl border border-light-border shadow-card p-6 sm:p-8 space-y-8">
          <div className="rounded-2xl p-5 bg-success-bg border border-success-border flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-white border border-success-border flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-success" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-success-text font-heading">
                Verified DTEAA Member
              </h2>
              <p className="text-sm text-success-text/90 mt-0.5 leading-relaxed">
                You are officially registered and verified. Your Alumni ID is{' '}
                <span className="font-mono font-bold text-navy-900">{userData.alumniId || '—'}</span>.
              </p>
            </div>
          </div>

          <IdCard userData={userData} />
        </div>
      ) : (
        <div className="rounded-2xl p-6 bg-warning-bg border border-warning-border flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-white border border-warning-border flex items-center justify-center shrink-0">
            <Clock className="w-6 h-6 text-warning" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-warning-text font-heading">
              {isPending ? 'Submission Received' : 'Registration Submitted'}
            </h2>
            <p className="text-sm text-warning-text/90 mt-1 leading-relaxed">
              {isPending
                ? 'Thank you for registering! Your membership is pending verification. Your Digital Alumni ID card will appear here once approved.'
                : 'Welcome to the DTE Alumni Association. Here is your profile summary.'}
            </p>
          </div>
        </div>
      )}

      {/* Profile Header Card */}
      <div className="bg-white rounded-2xl border border-light-border shadow-card p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
        {userData.personal.profilePhoto ? (
          <img
            src={userData.personal.profilePhoto}
            alt="Profile"
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover ring-4 ring-gold/40 shadow-md shrink-0"
          />
        ) : (
          <div className="w-24 h-24 sm:w-28 sm:h-28 bg-gradient-to-br from-navy-900 to-navy-700 rounded-full flex items-center justify-center text-gold-light text-4xl font-extrabold font-heading shadow-md shrink-0 ring-4 ring-gold/30">
            {(userData.personal.firstName?.charAt(0) || '') + (userData.personal.lastName?.charAt(0) || '')}
          </div>
        )}
        <div className="text-center sm:text-left flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-navy-900 font-heading">
              {userData.personal.firstName} {userData.personal.lastName}
            </h3>
            <Badge variant={isVerified ? 'success' : isPending ? 'warning' : 'error'} dot>
              {isVerified ? 'Verified' : isPending ? 'Pending' : 'Rejected'}
            </Badge>
          </div>
          <p className="text-base font-bold text-gold-dark mt-1">{userData.title || 'Alumni'}</p>
          <div className="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-sm text-light-text-secondary">
            {userData.alumniId && (
              <span className="font-mono font-semibold text-navy-900">{userData.alumniId}</span>
            )}
            <span>Batch of {userData.personal.passOutYear || '—'}</span>
          </div>
        </div>
      </div>

      {/* Personal Details */}
      <section className="bg-white rounded-2xl border border-light-border shadow-card p-6 sm:p-7">
        <h4 className="text-base sm:text-lg font-bold text-navy-900 font-heading flex items-center gap-2 pb-4 mb-5 border-b border-light-border">
          <UserIcon className="w-5 h-5 text-accent" aria-hidden="true" />
          Personal Details
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          <DetailItem label="Date of Birth" value={userData.personal.dob} />
          <DetailItem label="Blood Group" value={userData.personal.bloodGroup} />
          <DetailItem label="Highest Qualification" value={userData.personal.highestQualification} />
          <DetailItem label="Specialization" value={userData.personal.specialization} />
          <DetailItem label="Email" value={userData.personal.email} />
          <DetailItem label="Alternative Email" value={userData.personal.altEmail} />
        </div>
      </section>

      {/* Contact Information */}
      <section className="bg-white rounded-2xl border border-light-border shadow-card p-6 sm:p-7">
        <h4 className="text-base sm:text-lg font-bold text-navy-900 font-heading flex items-center gap-2 pb-4 mb-5 border-b border-light-border">
          <MapPin className="w-5 h-5 text-accent" aria-hidden="true" />
          Contact Information
        </h4>
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-4 rounded-xl bg-light-bg border border-light-border">
              <p className="text-xs font-bold uppercase tracking-wider text-gold-dark mb-1.5">Present Address</p>
              <p className="text-sm font-medium text-navy-900 leading-relaxed">
                {[
                  userData.contact.presentAddress?.city,
                  userData.contact.presentAddress?.state,
                  userData.contact.presentAddress?.country,
                ]
                  .filter(Boolean)
                  .join(', ') || '—'}
                {userData.contact.presentAddress?.pincode ? ` - ${userData.contact.presentAddress.pincode}` : ''}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-light-bg border border-light-border">
              <p className="text-xs font-bold uppercase tracking-wider text-gold-dark mb-1.5">Permanent Address</p>
              {userData.contact.sameAsPresentAddress ? (
                <p className="text-sm text-light-text-secondary italic">Same as present address</p>
              ) : (
                <p className="text-sm font-medium text-navy-900 leading-relaxed">
                  {[
                    userData.contact.permanentAddress?.city,
                    userData.contact.permanentAddress?.state,
                    userData.contact.permanentAddress?.country,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                  {userData.contact.permanentAddress?.pincode ? ` - ${userData.contact.permanentAddress.pincode}` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-1">
            <DetailItem label="Mobile Number" value={userData.contact.mobile} />
            <DetailItem label="Telephone Number" value={userData.contact.telephone} />
          </div>
        </div>
      </section>

      {/* Professional Details */}
      {(userData.experience.employee.length > 0 ||
        userData.experience.entrepreneur.length > 0 ||
        userData.experience.isOpenToWork) && (
        <section className="bg-white rounded-2xl border border-light-border shadow-card p-6 sm:p-7">
          <h4 className="text-base sm:text-lg font-bold text-navy-900 font-heading flex items-center gap-2 pb-4 mb-5 border-b border-light-border">
            <Briefcase className="w-5 h-5 text-accent" aria-hidden="true" />
            Professional Details
          </h4>
          <div className="space-y-3.5">
            {userData.experience.employee.map((exp) => (
              <div
                key={exp.id}
                className="p-4 border-l-4 border-navy-900 rounded-r-xl bg-light-bg border border-l-0 border-light-border"
              >
                <p className="font-bold text-navy-900 text-sm sm:text-base">
                  {exp.designation} <span className="font-medium text-light-text-secondary">at</span>{' '}
                  {exp.companyName}
                </p>
                <p className="text-xs font-medium text-light-text-muted mt-1">
                  {exp.startDate || '—'} to {exp.isCurrentEmployer ? 'Present' : exp.endDate || '—'}
                </p>
                <p className="text-xs text-light-text-secondary mt-1">
                  {[exp.city, exp.state, exp.country].filter(Boolean).join(', ') || '—'}
                </p>
              </div>
            ))}

            {userData.experience.entrepreneur.map((exp) => (
              <div
                key={exp.id}
                className="p-4 border-l-4 border-gold rounded-r-xl bg-gold-soft/40 border border-l-0 border-gold/30"
              >
                <p className="font-bold text-navy-900 text-sm sm:text-base">{exp.companyName}</p>
                <p className="text-xs font-semibold text-gold-dark mt-0.5">{exp.natureOfBusiness}</p>
                <p className="text-xs text-light-text-secondary mt-1.5">
                  {[exp.city, exp.state, exp.country].filter(Boolean).join(', ') || '—'}
                </p>
              </div>
            ))}

            {userData.experience.isOpenToWork && (
              <div className="p-5 border-l-4 border-success rounded-r-xl bg-success-bg/70 border border-l-0 border-success-border">
                <h5 className="font-bold text-sm text-success-text flex items-center gap-2">
                  <Mail className="w-4 h-4" />
                  Currently Open to Work
                </h5>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <DetailItem label="Technical Skills" value={userData.experience.openToWorkDetails.technicalSkills} />
                  <DetailItem label="Certifications" value={userData.experience.openToWorkDetails.certifications} />
                  <DetailItem label="Soft Skills" value={userData.experience.openToWorkDetails.softSkills} />
                  <DetailItem label="Other" value={userData.experience.openToWorkDetails.other} />
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

export default ProfilePage;
