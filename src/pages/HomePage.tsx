import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChevronDown, ArrowRight, CheckCircle2 } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { DonorSearchPanel } from '../components/DonorSearchPanel.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import {
  BLOOD_GROUPS,
  COMPATIBLE_DONORS_FOR_RECIPIENT,
  type BloodGroupCode,
} from '../shared/bloodCompatibility.ts';
import {
  extractApiError,
  formatShortDate,
  type AnnouncementItem,
  type CampItem,
  type PublicStats,
} from '../types/lifelink.ts';

const HERO_IMG = '/src/assets/images/hero_blood_donation_1797610127877.jpg';
const CAMP_IMG = '/src/assets/images/camp_community_drive_1797610125848.jpg';
const LAB_IMG = '/src/assets/images/lab_blood_storage_1797610127510.jpg';
const CARE_IMG = '/src/assets/images/donor_awareness_care_1797610129442.jpg';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name.'),
  email: z.string().trim().email('Please enter a valid email address.'),
  subject: z.string().trim().min(3, 'Please enter a subject.'),
  message: z.string().trim().min(10, 'Message must be at least 10 characters.'),
});

type ContactFormValues = z.infer<typeof contactSchema>;

const FAQ_ITEMS = [
  {
    q: 'Who can register as a blood donor on LifeLink?',
    a: 'Adults wishing to support voluntary blood donation can register and create a profile. Final medical eligibility for each donation is always assessed in person by qualified healthcare personnel at the blood bank or donation camp.',
  },
  {
    q: 'How does LifeLink protect donor privacy?',
    a: 'Only verified donors who explicitly enable visibility consent appear in donor search results. Names are abbreviated, and private phone numbers, email addresses, and street addresses are never displayed publicly.',
  },
  {
    q: 'Does a donor accepting a request mean the blood request is fulfilled?',
    a: 'No. A donor response simply expresses willingness to help. Hospital staff or administrators verify completed donations separately before updating request fulfillment or inventory records.',
  },
  {
    q: 'How are blood groups matched in requests?',
    a: 'LifeLink uses validated ABO and Rh red blood cell (RBC) compatibility rules on the server—for example, O-negative donors can support all RBC recipient groups, while AB-positive recipients can receive from all ABO/Rh groups.',
  },
  {
    q: 'Are statistics on this page real?',
    a: 'Yes. Every count displayed in the platform summary is queried directly from the PostgreSQL database. If sample demonstration records are loaded by an administrator for academic review, they are explicitly labeled.',
  },
];

const SAMPLE_TESTIMONIALS = [
  {
    quote:
      'Having blood group compatibility built into the search saved our care desk critical time when coordinating compatible donors for a surgical patient.',
    name: 'Dr. Kavitha Rao',
    role: 'Blood Bank Coordinator (Sample Testimonial)',
    org: 'Regional Teaching Hospital',
  },
  {
    quote:
      'I control whether my profile is visible, and I only receive alerts for requests that actually match my blood type.',
    name: 'Siddharth Menon',
    role: 'Voluntary Donor (Sample Testimonial)',
    org: 'LifeLink Community Member',
  },
];

export function HomePage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [selectedRecipient, setSelectedRecipient] = useState<BloodGroupCode>('A+');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [statsRes, campsRes, annRes] = await Promise.all([
          api.get('/public/stats'),
          api.get('/public/camps'),
          api.get('/public/announcements'),
        ]);
        if (!active) return;
        setStats(statsRes.data.stats);
        setCamps(campsRes.data.camps ?? []);
        setAnnouncements(annRes.data.announcements ?? []);
      } catch {
        // Leave empty states gracefully if backend is unreachable
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const onSubmitContact = async (values: ContactFormValues) => {
    setContactError(null);
    try {
      await api.post('/public/contact', values);
      setContactSubmitted(true);
      reset();
    } catch (err) {
      setContactError(extractApiError(err));
    }
  };

  const dashboardHref =
    user?.role === 'admin'
      ? '/admin'
      : user?.role === 'seeker'
        ? '/seeker'
        : user
          ? user.roleSelected
            ? '/donor'
            : '/onboarding'
          : '/login';

  return (
    <div className="min-h-screen bg-white text-[#1A1D21]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-neutral-200">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link to="/" className="whitespace-nowrap shrink-0" aria-label="LifeLink home">
            <BrandLogo />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5B6470]">
            <a href="#how-it-works" className="hover:text-[#1A1D21] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#find-donors" className="hover:text-[#1A1D21] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Find Donors
            </a>
            <a href="#camps" className="hover:text-[#1A1D21] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Camps
            </a>
            <a href="#faq" className="hover:text-[#1A1D21] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={dashboardHref}
              className="px-4 py-2 text-sm font-medium text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Portal' : 'Sign In'}
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split Section */}
        <section className="max-w-[1200px] mx-auto px-6 pt-12 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-[#9B1C1C]">
                Every Drop Counts. Every Donor Matters.
              </p>
              <h1
                className="mt-3 font-display font-bold tracking-tight text-[#1A1D21] leading-[1.1]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Coordinating blood donors, requests, and verified inventory in one place.
              </h1>
              <p className="mt-5 text-base leading-relaxed text-[#5B6470] max-w-xl">
                LifeLink connects voluntary blood donors, patients and hospital desks seeking compatible blood groups, and blood bank administrators with role-based workflows and full audit transparency.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  to={user ? dashboardHref : '/login?intent=donor'}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors whitespace-nowrap"
                >
                  Become a Donor
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to={user ? dashboardHref : '/login?intent=seeker'}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#1A1D21] border border-neutral-200 hover:bg-[#F8F9FA] rounded-lg transition-colors whitespace-nowrap"
                >
                  Request Blood
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] sm:min-h-[360px] rounded-xl overflow-hidden bg-[#F3F4F6] border border-neutral-200">
                <img
                  src={HERO_IMG}
                  alt="Modern sunlit blood donation center with welcoming medical staff"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Full-width Database-Backed Statistics Row */}
          <div className="mt-12 pt-8 border-t border-neutral-200 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <div className="font-mono text-3xl font-semibold text-[#1A1D21] tabular-nums">
                {stats ? stats.verifiedDonors : '—'}
              </div>
              <div className="mt-1 text-sm text-[#5B6470]">
                Verified donors ({stats ? stats.registeredDonors : 0} registered)
              </div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold text-[#1A1D21] tabular-nums">
                {stats ? stats.fulfilledRequests : '—'}
              </div>
              <div className="mt-1 text-sm text-[#5B6470]">
                Fulfilled requests ({stats ? stats.activeRequests : 0} active)
              </div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold text-[#1A1D21] tabular-nums">
                {stats ? stats.verifiedUnitsDonated : '—'}
              </div>
              <div className="mt-1 text-sm text-[#5B6470]">
                Verified units donated
              </div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold text-[#1A1D21] tabular-nums">
                {stats ? stats.upcomingCamps : '—'}
              </div>
              <div className="mt-1 text-sm text-[#5B6470]">
                Upcoming donation camps
              </div>
            </div>
          </div>
          {stats?.includesSampleData && (
            <p className="mt-4 text-xs text-amber-800">
              Note: Current totals include {stats.sampleDonorCount} clearly marked sample demonstration donor record(s) loaded for preview.
            </p>
          )}
        </section>

        {/* Published Announcements Banner (only rendered when real announcements exist) */}
        {announcements.length > 0 && (
          <section className="bg-[#FDF2F2] border-y border-red-100">
            <div className="max-w-[1200px] mx-auto px-6 py-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[#9B1C1C]">
                    Latest Announcement · {formatShortDate(announcements[0].publishedAt)}
                    {announcements[0].isSampleData ? ' · Sample Data' : ''}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#1A1D21]">
                    {announcements[0].title}
                  </div>
                  <p className="mt-0.5 text-sm text-[#5B6470] line-clamp-2">
                    {announcements[0].body}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* How LifeLink Works */}
        <section id="how-it-works" className="bg-[#F8F9FA] border-y border-neutral-200 py-20">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-[#1A1D21]">
                How LifeLink works
              </h2>
              <p className="mt-3 text-base text-[#5B6470] leading-relaxed">
                Three dedicated portals operate on one shared relational database with strict privacy controls and server-side verification.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="bg-white border border-neutral-200 rounded-xl p-6">
                <div className="font-mono text-xs font-medium text-[#9B1C1C]">01</div>
                <h3 className="mt-3 text-lg font-semibold text-[#1A1D21]">
                  Become a Verified Donor
                </h3>
                <p className="mt-2 text-sm text-[#5B6470] leading-relaxed">
                  Register your blood group, location, availability, and visibility consent. Administrators verify your profile before it appears in public compatible searches.
                </p>
              </div>
              <div className="bg-white border border-neutral-200 rounded-xl p-6">
                <div className="font-mono text-xs font-medium text-[#9B1C1C]">02</div>
                <h3 className="mt-3 text-lg font-semibold text-[#1A1D21]">
                  Submit &amp; Match Blood Requests
                </h3>
                <p className="mt-2 text-sm text-[#5B6470] leading-relaxed">
                  Seekers enter hospital details, units required, and urgency. Validated ABO/Rh rules alert compatible donors while tracking every status transition.
                </p>
              </div>
              <div className="bg-white border border-neutral-200 rounded-xl p-6">
                <div className="font-mono text-xs font-medium text-[#9B1C1C]">03</div>
                <h3 className="mt-3 text-lg font-semibold text-[#1A1D21]">
                  Track Verified Stock &amp; Donations
                </h3>
                <p className="mt-2 text-sm text-[#5B6470] leading-relaxed">
                  Donor interest is never confused with a completed donation. Administrators verify donations separately and manage blood bank inventory with full audit trails.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Privacy-Protected Donor Search */}
        <section id="find-donors" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="max-w-2xl mb-8">
            <h2 className="text-3xl font-bold tracking-tight text-[#1A1D21]">
              Search compatible verified donors
            </h2>
            <p className="mt-3 text-base text-[#5B6470] leading-relaxed">
              Filter by blood group and city using validated red blood cell compatibility rules. Personal contact details stay hidden until an authorized request match is accepted.
            </p>
          </div>
          <DonorSearchPanel mode="public" compact />
        </section>

        {/* Interactive Blood Compatibility Guide & Clinical Awareness */}
        <section className="bg-[#F8F9FA] border-y border-neutral-200 py-20">
          <div className="max-w-[1200px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <h2 className="text-3xl font-bold tracking-tight text-[#1A1D21]">
                Blood group compatibility guide
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#5B6470]">
                Select a recipient blood group to inspect compatible red blood cell (RBC) donor types. Final cross-matching is always performed in a licensed clinical laboratory prior to transfusion.
              </p>

              <div className="mt-6 grid grid-cols-4 gap-2" role="group" aria-label="Select recipient blood group">
                {BLOOD_GROUPS.map((bg) => (
                  <button
                    key={bg.code}
                    type="button"
                    onClick={() => setSelectedRecipient(bg.code)}
                    className={`py-2.5 text-sm font-mono font-semibold rounded-lg border transition-colors ${
                      selectedRecipient === bg.code
                        ? 'bg-[#9B1C1C] border-[#9B1C1C] text-white'
                        : 'bg-white border-neutral-200 text-[#1A1D21] hover:border-[#9B1C1C]'
                    }`}
                  >
                    {bg.code}
                  </button>
                ))}
              </div>

              <div className="mt-6 bg-white border border-neutral-200 rounded-xl p-6">
                <div className="text-xs font-medium text-[#5B6470]">
                  Recipient group {selectedRecipient} can receive RBCs from:
                </div>
                <div className="mt-2 font-mono text-xl font-semibold text-[#9B1C1C]">
                  {COMPATIBLE_DONORS_FOR_RECIPIENT[selectedRecipient].join(' · ')}
                </div>
                <p className="mt-3 text-sm text-[#5B6470] leading-relaxed">
                  {BLOOD_GROUPS.find((b) => b.code === selectedRecipient)?.description}
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl overflow-hidden border border-neutral-200 bg-white flex flex-col">
                <div className="aspect-[4/3] bg-[#F3F4F6] overflow-hidden">
                  <img
                    src={LAB_IMG}
                    alt="Modern clinical blood bank storage laboratory"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <div className="text-sm font-semibold text-[#1A1D21]">Tracked Cold Storage</div>
                  <p className="mt-1 text-xs text-[#5B6470] leading-relaxed">
                    Every unit batch tracks collection, expiry dates, and transactional adjustments.
                  </p>
                </div>
              </div>
              <div className="rounded-xl overflow-hidden border border-neutral-200 bg-white flex flex-col">
                <div className="aspect-[4/3] bg-[#F3F4F6] overflow-hidden">
                  <img
                    src={CARE_IMG}
                    alt="Nurse caring for blood donor during recovery"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <div className="text-sm font-semibold text-[#1A1D21]">Donor-First Care</div>
                  <p className="mt-1 text-xs text-[#5B6470] leading-relaxed">
                    Medical eligibility is always confirmed by qualified clinical professionals.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Upcoming Donation Camps */}
        <section id="camps" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <h2 className="text-3xl font-bold tracking-tight text-[#1A1D21]">
                Upcoming donation camps
              </h2>
              <p className="mt-3 text-base text-[#5B6470] leading-relaxed">
                Register ahead to reserve a spot at community blood drives. Capacity is enforced transactionally to prevent overbooking.
              </p>
              <div className="mt-6 aspect-[4/3] rounded-xl overflow-hidden border border-neutral-200 bg-[#F3F4F6]">
                <img
                  src={CAMP_IMG}
                  alt="Organized community blood donation drive"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              {camps.length === 0 ? (
                <div className="bg-[#F8F9FA] border border-neutral-200 rounded-xl p-8">
                  <h3 className="text-base font-semibold text-[#1A1D21]">
                    No upcoming camps scheduled yet
                  </h3>
                  <p className="mt-1 text-sm text-[#5B6470]">
                    Once administrators publish donation drives from the Admin Console, they will appear here with live seat availability.
                  </p>
                </div>
              ) : (
                camps.slice(0, 4).map((camp) => {
                  const seatsLeft = Math.max(0, camp.capacity - camp.registeredCount);
                  return (
                    <article
                      key={camp.id}
                      className="bg-white border border-neutral-200 rounded-xl p-6"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6470]">
                        <span className="tabular-nums font-medium text-[#1A1D21]">
                          {formatShortDate(camp.campDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {camp.startTime} – {camp.endTime}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{camp.city}</span>
                        {camp.isSampleData && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-medium">Sample Data</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-2 text-lg font-semibold text-[#1A1D21]">{camp.title}</h3>
                      <p className="mt-1.5 text-sm text-[#5B6470] leading-relaxed">
                        {camp.venue}, {camp.address}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-neutral-100">
                        <span className="text-xs text-[#5B6470] tabular-nums">
                          {seatsLeft} of {camp.capacity} seats remaining
                        </span>
                        <Link
                          to={user?.role === 'donor' ? '/donor/camps' : '/login?intent=donor'}
                          className="text-sm font-semibold text-[#9B1C1C] hover:underline whitespace-nowrap"
                        >
                          Reserve a seat →
                        </Link>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* Testimonials (Clearly Labeled Sample Content) */}
        <section className="bg-[#F8F9FA] border-y border-neutral-200 py-16">
          <div className="max-w-[1200px] mx-auto px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-8">
              <h2 className="text-2xl font-bold tracking-tight text-[#1A1D21]">
                Perspectives on coordinated donation
              </h2>
              <span className="text-xs text-[#5B6470]">
                Illustrative sample testimonials for preview
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {SAMPLE_TESTIMONIALS.map((t) => (
                <blockquote
                  key={t.name}
                  className="bg-white border border-neutral-200 rounded-xl p-6"
                >
                  <p className="text-sm leading-relaxed text-[#1A1D21]">“{t.quote}”</p>
                  <footer className="mt-4 text-xs text-[#5B6470]">
                    <span className="font-semibold text-[#1A1D21]">{t.name}</span> · {t.role} · {t.org}
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ & Contact Section */}
        <section id="faq" className="max-w-[1200px] mx-auto px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-6">
              <h2 className="text-3xl font-bold tracking-tight text-[#1A1D21]">
                Frequently asked questions
              </h2>
              <div className="mt-6 border-t border-neutral-200 divide-y divide-neutral-200">
                {FAQ_ITEMS.map((item, idx) => (
                  <div key={item.q} className="py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#1A1D21]"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#5B6470] shrink-0 transition-transform ${
                          openFaq === idx ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {openFaq === idx && (
                      <p className="mt-2.5 text-sm leading-relaxed text-[#5B6470]">{item.a}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              <h2 className="text-3xl font-bold tracking-tight text-[#1A1D21]">
                Contact the LifeLink team
              </h2>
              <p className="mt-2 text-sm text-[#5B6470]">
                Questions about hosting a camp, verifying a hospital desk, or donor support? Send a message directly to our administrators.
              </p>

              {contactSubmitted ? (
                <div className="mt-6 bg-white border border-emerald-200 rounded-xl p-6 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#1A1D21]">Message received</h3>
                    <p className="mt-1 text-sm text-[#5B6470]">
                      Your inquiry has been saved for the LifeLink administrator team.
                    </p>
                    <button
                      type="button"
                      onClick={() => setContactSubmitted(false)}
                      className="mt-3 text-sm font-medium text-[#9B1C1C] hover:underline"
                    >
                      Send another message
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit(onSubmitContact)}
                  className="mt-6 bg-white border border-neutral-200 rounded-xl p-6 space-y-4"
                >
                  {contactError && (
                    <div className="text-sm text-[#9B1C1C] bg-[#FDF2F2] border border-red-200 rounded-lg px-3 py-2">
                      {contactError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-medium text-[#5B6470] mb-1">
                        Full name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        {...register('name')}
                        className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
                      />
                      {errors.name && (
                        <p className="mt-1 text-xs text-[#9B1C1C]">{errors.name.message}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-medium text-[#5B6470] mb-1">
                        Email address
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        {...register('email')}
                        className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
                      />
                      {errors.email && (
                        <p className="mt-1 text-xs text-[#9B1C1C]">{errors.email.message}</p>
                      )}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="contact-subject" className="block text-xs font-medium text-[#5B6470] mb-1">
                      Subject
                    </label>
                    <input
                      id="contact-subject"
                      type="text"
                      {...register('subject')}
                      className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
                    />
                    {errors.subject && (
                      <p className="mt-1 text-xs text-[#9B1C1C]">{errors.subject.message}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="contact-message" className="block text-xs font-medium text-[#5B6470] mb-1">
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      {...register('message')}
                      className="w-full p-3 text-sm border border-neutral-200 rounded-lg"
                    />
                    {errors.message && (
                      <p className="mt-1 text-xs text-[#9B1C1C]">{errors.message.message}</p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors disabled:opacity-60"
                  >
                    {isSubmitting ? 'Sending...' : 'Send inquiry'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-neutral-200 bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandLogo />
            <p className="mt-2 text-xs text-[#5B6470]">
              Every Drop Counts. Every Donor Matters.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#5B6470]">
            <a href="#how-it-works" className="hover:text-[#1A1D21]">How It Works</a>
            <a href="#find-donors" className="hover:text-[#1A1D21]">Find Donors</a>
            <a href="#camps" className="hover:text-[#1A1D21]">Camps</a>
            <a href="#faq" className="hover:text-[#1A1D21]">FAQ</a>
            <Link to="/login" className="hover:text-[#1A1D21]">Portal Sign In</Link>
          </div>
          <div className="text-xs text-[#5B6470]">
            © {new Date().getFullYear()} LifeLink Platform
          </div>
        </div>
      </footer>
    </div>
  );
}
