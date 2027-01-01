import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Shield,
  Database,
  Lock,
  MessageSquare,
  Calendar,
  UserCheck,
  Globe,
  Clock,
  FileText,
  Cookie,
  Users,
  RefreshCw,
  Mail,
  Phone,
  MapPin,
} from 'lucide-react';
import Navbar from './home/Navbar';
import Footer from './home/Footer';

interface PrivacyPolicyPageProps {
  onBack: () => void;
  onViewAbout?: () => void;
  onViewGallery?: () => void;
  onLoginClick?: () => void;
  isLoggedIn?: boolean;
  userName?: string;
  onLogout?: () => void;
  onDashboardClick?: () => void;
  isAdmin?: boolean;
  onAdminClick?: () => void;
}

const EFFECTIVE_DATE = 'December 27, 2026';
const CANONICAL_URL = 'https://dteaa.com/privacy-policy';
const PAGE_TITLE = 'Privacy Policy | Dindigul Tool Engineering Alumni Association (DTEAA)';
const PAGE_DESCRIPTION =
  'Privacy Policy for the Dindigul Tool Engineering Alumni Association (DTEAA) website, alumni portal, event registrations, donations, and WhatsApp alumni assistant.';

const SECTIONS = [
  { id: 'introduction', label: '1. Introduction' },
  { id: 'information-we-collect', label: '2. Information We Collect' },
  { id: 'google-authentication', label: '3. Google Authentication' },
  { id: 'alumni-registration', label: '4. Alumni Registration and Profile Management' },
  { id: 'event-registration', label: '5. Event Registration' },
  { id: 'whatsapp-chatbot', label: '6. WhatsApp Chatbot and Communications' },
  { id: 'how-we-use-information', label: '7. How We Use Information' },
  { id: 'third-party-services', label: '8. Third-Party Services and Data Sharing' },
  { id: 'data-security', label: '9. Data Security' },
  { id: 'data-retention', label: '10. Data Retention' },
  { id: 'user-rights', label: '11. User Rights and Data Deletion Requests' },
  { id: 'cookies-and-analytics', label: '12. Cookies and Analytics' },
  { id: 'childrens-privacy', label: '13. Children\'s Privacy' },
  { id: 'policy-updates', label: '14. Policy Updates' },
  { id: 'contact-information', label: '15. Contact Information' },
];

const PrivacyPolicyPage: React.FC<PrivacyPolicyPageProps> = ({
  onBack,
  onViewAbout,
  onViewGallery,
  onLoginClick,
  isLoggedIn,
  userName,
  onLogout,
  onDashboardClick,
  isAdmin,
  onAdminClick,
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0 });

    const previousTitle = document.title;
    const savedAttrs: Array<{ element: Element; attr: string; value: string | null }> = [];

    const setMetaAttr = (selector: string, attr: string, nextValue: string) => {
      const element = document.querySelector(selector);
      if (!element) return;
      savedAttrs.push({ element, attr, value: element.getAttribute(attr) });
      element.setAttribute(attr, nextValue);
    };

    document.title = PAGE_TITLE;
    setMetaAttr('meta[name="description"]', 'content', PAGE_DESCRIPTION);
    setMetaAttr('link[rel="canonical"]', 'href', CANONICAL_URL);
    setMetaAttr('meta[property="og:title"]', 'content', PAGE_TITLE);
    setMetaAttr('meta[property="og:description"]', 'content', PAGE_DESCRIPTION);
    setMetaAttr('meta[property="og:url"]', 'content', CANONICAL_URL);
    setMetaAttr('meta[name="twitter:title"]', 'content', PAGE_TITLE);
    setMetaAttr('meta[name="twitter:description"]', 'content', PAGE_DESCRIPTION);

    return () => {
      document.title = previousTitle;
      for (const item of savedAttrs) {
        if (item.value === null) {
          item.element.removeAttribute(item.attr);
        } else {
          item.element.setAttribute(item.attr, item.value);
        }
      }
    };
  }, []);

  const handleFooterPrivacyClick = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-bg text-light-text-primary font-sans transition-colors duration-300">
      <Navbar
        onLoginClick={onLoginClick || (() => {})}
        onHomeClick={onBack}
        onViewAbout={onViewAbout}
        onViewGallery={onViewGallery}
        isLoggedIn={isLoggedIn}
        userName={userName}
        onLogout={onLogout}
        onDashboardClick={onDashboardClick}
        isAdmin={isAdmin}
        onAdminClick={onAdminClick}
      />

      {/* Hero Banner */}
      <section className="py-12 pt-28 bg-gradient-to-br from-primary/10 to-primary/5 border-b border-light-border">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 mb-6 text-sm font-medium text-light-text-secondary hover:text-primary transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Home
          </button>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold uppercase tracking-wide mb-4">
              <Shield className="w-4 h-4" aria-hidden="true" />
              Legal &amp; Privacy
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-light-text-primary font-heading mb-3">
              Privacy Policy
            </h1>
            <p className="text-lg text-light-text-secondary mb-2">
              Dindigul Tool Engineering Alumni Association (DTEAA)
            </p>
            <p className="text-sm font-medium text-primary">
              Effective Date: {EFFECTIVE_DATE}
            </p>
          </motion.div>
        </div>
      </section>

      {/* Main Content */}
      <main className="flex-grow max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        {/* Table of Contents */}
        <nav
          aria-label="Privacy Policy sections"
          className="bg-light-card border border-light-border rounded-2xl p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-light-text-primary font-heading mb-4">
            Contents
          </h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="text-light-text-secondary hover:text-primary hover:underline transition-colors"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {/* Policy Document */}
        <article className="bg-light-card border border-light-border rounded-2xl shadow-sm p-6 sm:p-10 space-y-10 leading-relaxed text-light-text-secondary">
          {/* 1. Introduction */}
          <section id="introduction" aria-labelledby="heading-introduction" className="scroll-mt-24 space-y-3">
            <h2 id="heading-introduction" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <FileText className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              1. Introduction
            </h2>
            <p>
              The <strong className="text-light-text-primary">Dindigul Tool Engineering Alumni Association (DTEAA)</strong>{' '}
              (Registration No: <span className="font-medium text-light-text-primary">SRG/DINDUGUL/56/2025</span>) is the
              official alumni association of the Institute of Tool Engineering, Dindigul, Tamil Nadu, India.
            </p>
            <p>
              This Privacy Policy explains how DTEAA collects, uses, stores, protects, and shares personal information when
              you visit our website (<a href="https://dteaa.com" className="text-primary hover:underline">https://dteaa.com</a>),
              sign in to the alumni portal, register for membership, update your alumni profile, register for association
              events, submit event donations or sponsorships, or interact with the DTEAA Alumni Assistant on WhatsApp.
            </p>
            <p>
              If you have any questions about this policy or how your information is handled, please contact us at{' '}
              <a href="mailto:contact@dteaa.com" className="text-primary font-medium hover:underline">
                contact@dteaa.com
              </a>
              .
            </p>
          </section>

          {/* 2. Information We Collect */}
          <section id="information-we-collect" aria-labelledby="heading-information-we-collect" className="scroll-mt-24 space-y-4">
            <h2 id="heading-information-we-collect" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Database className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              2. Information We Collect
            </h2>
            <p>
              We collect only the information you provide directly through our website, forms, authentication flow, or
              WhatsApp messages, as well as technical identifiers generated to operate your account and interactions:
            </p>
            <ul className="list-disc pl-6 space-y-2.5">
              <li>
                <strong className="text-light-text-primary">Account and Authentication Identifiers:</strong> Internal user
                account identifier created upon sign-in, assigned Alumni ID (format <code className="text-xs bg-light-bg px-1.5 py-0.5 rounded border border-light-border">DTEAA-YYYY-NNNN</code>),
                account role (member or administrator), membership verification status (pending, verified, or rejected),
                and administrator review comments where applicable.
              </li>
              <li>
                <strong className="text-light-text-primary">Personal and Educational Details:</strong> First name, last
                name, year of pass out, date of birth, blood group, primary email address, optional alternate email
                address, highest qualification, specialization, and optional profile photograph.
              </li>
              <li>
                <strong className="text-light-text-primary">Contact and Address Details:</strong> Mobile number, optional
                telephone number, present address (city, state, pincode, country), and permanent address (city, state,
                pincode, country, or an indication that it matches your present address).
              </li>
              <li>
                <strong className="text-light-text-primary">Professional and Career Details:</strong> Employment history
                (company name, designation, start date, end date, whether it is your current employer, city, state, and
                country), entrepreneurship details (company name, nature of business, city, state, and country), and
                optional &ldquo;Open to Work&rdquo; information (technical skills, certifications, soft skills, and other
                career notes).
              </li>
              <li>
                <strong className="text-light-text-primary">Directory Privacy Preferences:</strong> Your chosen visibility
                settings controlling whether your email address, phone number, company, and location are displayed to
                other verified alumni in the member directory.
              </li>
              <li>
                <strong className="text-light-text-primary">Membership Verification Receipts:</strong> Payment receipt
                images or files uploaded during membership verification or resubmission, where applicable.
              </li>
              <li>
                <strong className="text-light-text-primary">Event Registration Details:</strong> Event identifier,
                attendance status (attending without family, attending with family, or not attending), number of
                accompanying family members, total participant count, T-shirt size for attending alumni, meal preference
                (where applicable for an event), payment receipt or amount paid (where applicable for an event),
                registration approval status, and issued e-voucher records (where applicable).
              </li>
              <li>
                <strong className="text-light-text-primary">Donation and Sponsorship Form Details:</strong> For signed-in
                members, your user and alumni identifiers, event identifier, donation or sponsorship amount, and uploaded
                payment receipt. For guest donors and sponsors, your full name, email address, phone number, optional
                organization name, amount, and uploaded payment receipt.
              </li>
              <li>
                <strong className="text-light-text-primary">WhatsApp Communication Details:</strong> When you message the
                DTEAA WhatsApp account, we receive and store your phone number (in international E.164 format), message
                type and text content, WhatsApp provider message identifiers, delivery status notifications (sent,
                delivered, read, or failed), your selected language preference (English or Tamil), conversation state, and
                message timestamps.
              </li>
            </ul>
          </section>

          {/* 3. Google Authentication */}
          <section id="google-authentication" aria-labelledby="heading-google-authentication" className="scroll-mt-24 space-y-3">
            <h2 id="heading-google-authentication" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <UserCheck className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              3. Google Authentication
            </h2>
            <p>
              Our website uses <strong className="text-light-text-primary">Google Sign-In</strong> (via Supabase
              Authentication) to let alumni authenticate securely without creating a separate password.
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-light-text-primary">Information Received from Google:</strong> When you choose
                &ldquo;Sign in with Google,&rdquo; Google shares basic account profile details used by our application —
                specifically your <strong className="text-light-text-primary">email address</strong> and{' '}
                <strong className="text-light-text-primary">full name</strong> (used to prefill your registration form).
              </li>
              <li>
                <strong className="text-light-text-primary">What We Do Not Access:</strong> DTEAA does not receive your
                Google password and does not request access to your Gmail messages, Google Drive files, Google Contacts,
                or Google Calendar.
              </li>
              <li>
                <strong className="text-light-text-primary">How Authentication Is Used:</strong> Your authenticated
                session is used strictly to identify your account so you can complete alumni registration, manage your
                profile, access verified member features (such as the alumni directory and digital membership ID card),
                and register for events.
              </li>
              <li>
                <strong className="text-light-text-primary">Handling of Session Data:</strong> Authentication tokens and
                session state are managed by Supabase Auth in your browser&rsquo;s local storage so you remain signed in
                until you log out or your session expires. Public pages, including this Privacy Policy, About, Gallery,
                and Guest Sponsorship pages, do not require Google Sign-In.
              </li>
            </ul>
          </section>

          {/* 4. Alumni Registration and Profile Management */}
          <section id="alumni-registration" aria-labelledby="heading-alumni-registration" className="scroll-mt-24 space-y-3">
            <h2 id="heading-alumni-registration" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Users className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              4. Alumni Registration and Profile Management
            </h2>
            <p>
              After signing in with Google, alumni submit a multi-step registration form containing personal, educational,
              contact, and career details. A sequential Alumni ID is assigned upon submission. Profile information is
              used within DTEAA to verify membership, issue digital ID cards, coordinate alumni activities, and support
              alumni networking.
            </p>
            <p>Our portal maintains three distinct registration statuses:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-light-text-primary">Pending Registrations:</strong> Newly submitted registrations
                await review by authorized DTEAA administrators. Pending members do not yet have access to the full
                member dashboard, digital membership ID card, or alumni directory, and are not shown to other alumni in
                the verified directory. Pending members may still respond to open event registrations (such as Grand Trio Festival &
                ALUMNI MEET 2027) unless their membership is rejected.
              </li>
              <li>
                <strong className="text-light-text-primary">Verified (Approved) Registrations:</strong> Once an
                administrator approves a registration, the member gains access to the member dashboard, digital membership
                ID card, profile editing tools, directory privacy controls, and the verified alumni directory. Other
                verified members can view profile information subject to your directory privacy toggles (email, phone,
                company, and location).
              </li>
              <li>
                <strong className="text-light-text-primary">Rejected Registrations:</strong> If an administrator cannot
                approve a submission, the registration is marked as rejected with review comments visible only to that
                member and administrators, allowing the member to correct information or upload an updated receipt and
                resubmit for review.
              </li>
            </ul>
          </section>

          {/* 5. Event Registration */}
          <section id="event-registration" aria-labelledby="heading-event-registration" className="scroll-mt-24 space-y-3">
            <h2 id="heading-event-registration" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Calendar className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              5. Event Registration
            </h2>
            <p>
              When you register for an association event (such as Grand Trio Festival & ALUMNI MEET 2027), we collect your attendance choice,
              whether you are attending with family, the <strong className="text-light-text-primary">number</strong> of
              accompanying family members, total participant count, and T-shirt size (for attending alumni). For certain
              events, meal preferences, payment receipts, amount paid, or e-voucher details may also be recorded. We do
              not collect individual names or personal details of accompanying family members in the current event
              registration form.
            </p>
            <p>
              If you voluntarily submit an event donation or sponsorship, we collect the donation amount and uploaded
              payment receipt (and, for guests who are not signed in as members, your name, email address, phone number,
              and optional organization name).
            </p>
            <p>
              Event registration and donation information is used solely for event planning, venue and catering logistics,
              T-shirt sizing, verifying contributions, issuing confirmations or e-vouchers, and sending event-related
              communications. Access to complete event registration lists and uploaded receipts is restricted to
              authorized DTEAA administrators.
            </p>
          </section>

          {/* 6. WhatsApp Chatbot and Communications */}
          <section id="whatsapp-chatbot" aria-labelledby="heading-whatsapp-chatbot" className="scroll-mt-24 space-y-4">
            <h2 id="heading-whatsapp-chatbot" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <MessageSquare className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              6. WhatsApp Chatbot and Communications
            </h2>
            <p>
              DTEAA operates the <strong className="text-light-text-primary">DTEAA Alumni Assistant</strong> using
              Meta&rsquo;s WhatsApp Business Platform (WhatsApp Business Cloud API) to communicate with alumni and
              enquirers who choose to message our official WhatsApp account.
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-light-text-primary">Information Received:</strong> When you send a message to our
                WhatsApp account, we receive your WhatsApp phone number, message type, text content, message identifier,
                and delivery status updates for outbound replies.
              </li>
              <li>
                <strong className="text-light-text-primary">How It Is Used:</strong> We use your phone number, message
                content, and saved language preference solely to respond to your messages, present menu options, maintain
                conversation continuity, and troubleshoot delivery issues.
              </li>
              <li>
                <strong className="text-light-text-primary">Currently Implemented Functionality:</strong> In its current
                phase, the WhatsApp assistant provides bilingual (English and Tamil) language selection and menu-based
                text responses only. It does <strong className="text-light-text-primary">not</strong> currently support
                alumni registration, event RSVP or registration, profile updates, volunteer assignment, voice message
                processing, AI-generated responses, or unsolicited bulk messaging.
              </li>
              <li>
                <strong className="text-light-text-primary">Potential Future Functionality:</strong> Future updates may
                introduce workflows such as alumni registration intake (subject to administrator verification), event
                registration, profile updates, frequently asked questions, or volunteer handoff. Any such features will
                be enabled only after the corresponding verification and consent processes are implemented and this
                Privacy Policy is updated as needed.
              </li>
              <li>
                <strong className="text-light-text-primary">Meta&rsquo;s WhatsApp Business Platform:</strong> Messages
                exchanged with the DTEAA Alumni Assistant are transmitted through Meta Platforms, Inc.&rsquo;s WhatsApp
                Business Platform and are also subject to WhatsApp&rsquo;s and Meta&rsquo;s own terms of service and
                privacy policies.
              </li>
            </ul>
          </section>

          {/* 7. How We Use Information */}
          <section id="how-we-use-information" aria-labelledby="heading-how-we-use-information" className="scroll-mt-24 space-y-3">
            <h2 id="heading-how-we-use-information" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Shield className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              7. How We Use Information
            </h2>
            <p>DTEAA uses collected personal information for the following legitimate association purposes:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li>Identifying alumni and issuing sequential DTEAA Alumni IDs.</li>
              <li>Administering membership registrations, reviewing submissions, and approving or rejecting applications.</li>
              <li>Providing verified members with dashboard access, profile management, and digital membership ID cards.</li>
              <li>Facilitating alumni networking within the verified directory in accordance with member privacy settings.</li>
              <li>Organizing events, estimating attendance and T-shirt requirements, and verifying donations or sponsorships.</li>
              <li>Communicating association updates and responding to user-initiated enquiries, including via WhatsApp.</li>
              <li>Operating, maintaining, troubleshooting, and protecting the security of our website and services.</li>
            </ul>
          </section>

          {/* 8. Third-Party Services and Data Sharing */}
          <section id="third-party-services" aria-labelledby="heading-third-party-services" className="scroll-mt-24 space-y-4">
            <h2 id="heading-third-party-services" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Globe className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              8. Third-Party Services and Data Sharing
            </h2>
            <p>
              <strong className="text-light-text-primary">
                DTEAA does not sell, rent, or trade your personal information to third parties.
              </strong>{' '}
              We share or process information only through the service providers needed to run our website and
              communications, and within our association as described below:
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-light-text-primary">Supabase:</strong> Provides our backend database, Google
                OAuth authentication integration, file storage (for profile photos, membership receipts, and donation
                receipts), and server-side functions.
              </li>
              <li>
                <strong className="text-light-text-primary">Google:</strong> Provides Google Sign-In authentication for
                the alumni portal and delivers web fonts (Google Fonts) used by the website interface.
              </li>
              <li>
                <strong className="text-light-text-primary">Meta Platforms (WhatsApp Business Platform):</strong>{' '}
                Transmits inbound and outbound WhatsApp messages and delivery status notifications between users and the
                DTEAA Alumni Assistant.
              </li>
              <li>
                <strong className="text-light-text-primary">Render:</strong> Hosts and delivers the static DTEAA website
                at <a href="https://dteaa.com" className="text-primary hover:underline">https://dteaa.com</a>.
              </li>
            </ul>
            <p>
              Within DTEAA, profile information is accessible to authorized administrators for membership verification,
              event coordination, and support. Certain profile fields may also be viewed by other verified alumni in the
              directory based on your privacy settings. We may also disclose information if required to do so by
              applicable law or valid legal process.
            </p>
          </section>

          {/* 9. Data Security */}
          <section id="data-security" aria-labelledby="heading-data-security" className="scroll-mt-24 space-y-3">
            <h2 id="heading-data-security" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              9. Data Security
            </h2>
            <p>
              We take reasonable technical and organizational measures to safeguard personal information processed by
              DTEAA, including:
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>Serving the website over HTTPS.</li>
              <li>
                Using database Row Level Security (RLS) and role-based access controls so members can access and modify
                only their own records, while administrative access is restricted to authorized administrators and
                protected against unauthorized role changes.
              </li>
              <li>
                Storing event donation receipts in private storage accessible only to authorized administrators via
                short-lived signed links.
              </li>
              <li>
                Keeping WhatsApp conversation and message records in private server-side storage that is not accessible
                directly from web browsers, and verifying cryptographic signatures on inbound WhatsApp webhook requests.
              </li>
            </ul>
            <p>
              While we work to protect your information, no method of electronic transmission or storage is completely
              secure, and we cannot guarantee absolute security.
            </p>
          </section>

          {/* 10. Data Retention */}
          <section id="data-retention" aria-labelledby="heading-data-retention" className="scroll-mt-24 space-y-3">
            <h2 id="heading-data-retention" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              10. Data Retention
            </h2>
            <p>
              We retain alumni membership records, event registration details, donation and sponsorship records, and
              WhatsApp communication logs for as long as necessary to administer the association, organize events,
              provide member services, maintain records, and troubleshoot technical issues, or until a valid deletion
              request is reviewed and processed where applicable.
            </p>
            <p className="bg-light-bg border border-light-border rounded-xl p-4 text-sm">
              <strong className="text-light-text-primary">Note:</strong> DTEAA has not yet adopted a fixed automated
              retention schedule or automatic deletion period for alumni records or WhatsApp message logs. Specific
              retention durations remain subject to confirmation by the association&rsquo;s administrators.
            </p>
          </section>

          {/* 11. User Rights and Data Deletion Requests */}
          <section id="user-rights" aria-labelledby="heading-user-rights" className="scroll-mt-24 space-y-3">
            <h2 id="heading-user-rights" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <UserCheck className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              11. User Rights and Data Deletion Requests
            </h2>
            <p>Depending on applicable law and association policies, you may contact DTEAA to request:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-light-text-primary">Access:</strong> A summary of the personal information DTEAA
                holds about you.
              </li>
              <li>
                <strong className="text-light-text-primary">Correction:</strong> Updates to inaccurate or outdated
                information. Verified members can also update many profile fields and directory visibility preferences
                directly within the member dashboard.
              </li>
              <li>
                <strong className="text-light-text-primary">Deletion:</strong> Removal of your alumni profile or WhatsApp
                communication records where applicable, subject to identity verification and any necessary association,
                audit, or financial record-keeping obligations.
              </li>
              <li>
                <strong className="text-light-text-primary">Privacy Assistance:</strong> Help with any questions or
                concerns regarding how your information is processed.
              </li>
            </ul>
            <p>
              To submit a request, email{' '}
              <a href="mailto:contact@dteaa.com" className="text-primary font-medium hover:underline">
                contact@dteaa.com
              </a>{' '}
              with your name, registered email address or phone number, and details of your request. Automated
              self-service account deletion is not currently available in the website portal; all deletion requests are
              reviewed and handled manually by authorized DTEAA administrators.
            </p>
          </section>

          {/* 12. Cookies and Analytics */}
          <section id="cookies-and-analytics" aria-labelledby="heading-cookies-and-analytics" className="scroll-mt-24 space-y-3">
            <h2 id="heading-cookies-and-analytics" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Cookie className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              12. Cookies and Analytics
            </h2>
            <p>
              DTEAA does <strong className="text-light-text-primary">not</strong> use third-party web analytics tools,
              advertising cookies, or cross-site behavioral tracking scripts on our website.
            </p>
            <p>
              Instead, our application uses standard browser storage strictly required for core site functionality:
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-light-text-primary">Local Storage (<code className="text-xs bg-light-bg px-1.5 py-0.5 rounded border border-light-border">localStorage</code>):</strong>{' '}
                Used to maintain your signed-in authentication session (managed by Supabase Auth), store the site theme
                preference, and temporarily hold in-progress alumni registration form drafts until registration is
                completed.
              </li>
              <li>
                <strong className="text-light-text-primary">Session Storage (<code className="text-xs bg-light-bg px-1.5 py-0.5 rounded border border-light-border">sessionStorage</code>):</strong>{' '}
                Used to remember navigation intent across Google Sign-In redirects (such as returning you to event
                registration) and to avoid repeatedly showing the optional event donation popup within the same browser
                session.
              </li>
            </ul>
          </section>

          {/* 13. Children's Privacy */}
          <section id="childrens-privacy" aria-labelledby="heading-childrens-privacy" className="scroll-mt-24 space-y-3">
            <h2 id="heading-childrens-privacy" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Users className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              13. Children&rsquo;s Privacy
            </h2>
            <p>
              The DTEAA website, alumni portal, and WhatsApp assistant are intended for adult alumni, members, donors,
              and supporters of the Institute of Tool Engineering, Dindigul, and are not directed at children. We do not
              knowingly collect personal information directly from children. Where members indicate they are attending an
              event with family, only a total count of accompanying family members is collected.
            </p>
            <p>
              If you believe a child&rsquo;s personal information has been submitted to DTEAA, please contact us at{' '}
              <a href="mailto:contact@dteaa.com" className="text-primary font-medium hover:underline">
                contact@dteaa.com
              </a>{' '}
              so we can review and remove the information where appropriate.
            </p>
          </section>

          {/* 14. Policy Updates */}
          <section id="policy-updates" aria-labelledby="heading-policy-updates" className="scroll-mt-24 space-y-3">
            <h2 id="heading-policy-updates" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <RefreshCw className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              14. Policy Updates
            </h2>
            <p>
              We may update this Privacy Policy from time to time to reflect changes in our website, association
              practices, WhatsApp assistant capabilities, or applicable requirements. When material changes are made, we
              will post the updated policy at{' '}
              <a href={CANONICAL_URL} className="text-primary hover:underline">
                {CANONICAL_URL}
              </a>{' '}
              and revise the Effective Date displayed at the top of this page.
            </p>
          </section>

          {/* 15. Contact Information */}
          <section id="contact-information" aria-labelledby="heading-contact-information" className="scroll-mt-24 space-y-4">
            <h2 id="heading-contact-information" className="text-xl sm:text-2xl font-bold text-light-text-primary font-heading flex items-center gap-2.5">
              <Mail className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              15. Contact Information
            </h2>
            <p>
              For privacy enquiries, access or correction requests, or data deletion requests, please contact the
              association using the official details below:
            </p>
            <div className="bg-light-bg border border-light-border rounded-xl p-5 space-y-3 text-sm sm:text-base">
              <p className="font-bold text-light-text-primary">
                Dindigul Tool Engineering Alumni Association (DTEAA)
              </p>
              <p className="text-xs text-light-text-secondary">
                Registration No: SRG/DINDUGUL/56/2025
              </p>
              <ul className="space-y-2.5 pt-1">
                <li className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-primary mt-0.5 shrink-0" aria-hidden="true" />
                  <span>
                    43/16, Balasubramaniam Oil Mill Compound, Natham Road, Adianoothu, Dindigul - 624003, Tamil Nadu,
                    India
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <Phone className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                  <a href="tel:+919043672733" className="hover:text-primary transition-colors">
                    +91 90436 72733
                  </a>
                </li>
                <li className="flex items-center gap-3">
                  <Mail className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                  <a href="mailto:contact@dteaa.com" className="text-primary font-medium hover:underline">
                    contact@dteaa.com
                  </a>
                </li>
                <li className="flex items-center gap-3">
                  <Globe className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                  <a href="https://dteaa.com" className="text-primary hover:underline">
                    https://dteaa.com
                  </a>
                </li>
              </ul>
            </div>
          </section>
        </article>
      </main>

      <Footer
        onViewAbout={onViewAbout}
        onViewPrivacyPolicy={handleFooterPrivacyClick}
      />
    </div>
  );
};

export default PrivacyPolicyPage;
