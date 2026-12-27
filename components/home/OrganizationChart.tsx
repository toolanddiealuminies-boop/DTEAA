import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { supabase } from '../../lib/supabaseClient';
import { SectionHeading } from '../ui';
import { EASE_PREMIUM } from '../ui/MotionPrimitives';

interface Member {
  id: string;
  alumni_id: string | null;
  name: string;
  role: string;
  image: string;
  display_order: number;
}

// Fallback data in case Supabase fetch fails
const fallbackMembers: Omit<Member, 'id' | 'alumni_id' | 'display_order'>[] = [
  { name: 'Manikandan V', role: 'President', image: '/ec_memebers/Manikandan V.jpg' },
  { name: 'Vijay Kumar D', role: 'Vice President', image: '/ec_memebers/Vijay Kumar D.jpg' },
  { name: 'Durai Kannan', role: 'Treasurer', image: '/ec_memebers/Durai Kannan.jpg' },
  { name: 'Kannan S', role: 'General Secretary', image: '/ec_memebers/Kannan.jpeg' },
  { name: 'Gopi A', role: 'Joint Secretary', image: '/ec_memebers/Gopi A.jpg' },
  { name: 'Kumaresan', role: 'Regional Vice President - Abroad', image: '/ec_memebers/Kumaresan.jpg' },
  { name: 'Kannan S', role: 'Regional Vice President - Chennai', image: '/ec_memebers/Kannan S.jpg' },
  { name: 'Prasath S', role: 'Regional Vice President - Coimbatore', image: '/ec_memebers/Prasath S.jpg' },
  { name: 'Palanikumar C', role: 'Regional Vice President - Dindigul', image: '/ec_memebers/Palani C.jpg' },
  { name: 'Suresh', role: 'Regional Joint Secretary - North India', image: '/ec_memebers/Suresh.jpeg' },
  { name: 'Saravanan', role: 'Regional Joint Secretary - Abroad', image: '/ec_memebers/Saravanan.jpg' },
  { name: 'Ayyappan', role: 'Regional Joint Secretary - Chennai', image: '/ec_memebers/Ayyappan.jpg' },
  { name: 'Durai Raj', role: 'Regional Joint Secretary - Coimbatore', image: '/ec_memebers/Durai Raj.jpg' },
  { name: 'Selvakumaran A', role: 'Regional Joint Secretary - Dindigul', image: '/ec_memebers/Selvakumaran.jpeg' },
  { name: 'Chitambaram', role: 'Regional Vice President - North India', image: '/ec_memebers/Chitambaram.jpg' },
  { name: 'Kanagaraj M', role: 'Advisory Committee Member', image: '/ec_memebers/Kanagaraj M.jpg' },
  { name: 'Sankarlal S', role: 'Advisory Committee Member', image: '/ec_memebers/Sankarlal S.jpg' },
  { name: 'Murali Mohan', role: 'Head – IT & Digital Platforms', image: '/ec_memebers/Murali Mohan.jpeg' },
];

const OrganizationChart: React.FC = () => {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchExecutiveCommittee();
  }, []);

  const fetchExecutiveCommittee = async () => {
    try {
      const { data, error } = await supabase
        .from('executive_committee')
        .select('id, alumni_id, name, role, image, display_order')
        .eq('is_active', true)
        .order('display_order', { ascending: true });

      if (error) {
        console.error('Error fetching executive committee:', error);
        setMembers(
          fallbackMembers.map((m, i) => ({
            ...m,
            id: `fallback-${i}`,
            alumni_id: null,
            display_order: i,
          }))
        );
        return;
      }

      if (data && data.length > 0) {
        setMembers(data);
      } else {
        setMembers(
          fallbackMembers.map((m, i) => ({
            ...m,
            id: `fallback-${i}`,
            alumni_id: null,
            display_order: i,
          }))
        );
      }
    } catch (err) {
      console.error('Fetch error:', err);
      setMembers(
        fallbackMembers.map((m, i) => ({
          ...m,
          id: `fallback-${i}`,
          alumni_id: null,
          display_order: i,
        }))
      );
    } finally {
      setLoading(false);
    }
  };

  const isCoreLeader = (role: string) =>
    /^(President|Vice President|General Secretary|Treasurer|Joint Secretary)$/i.test(role.trim());

  return (
    <section id="organization-chart" className="py-20 sm:py-24 bg-white border-y border-light-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Leadership"
          title="Executive Committee"
          subtitle="Dedicated office bearers, regional representatives, and advisors guiding the DTEAA community forward."
          className="mb-14"
        />

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div
                key={i}
                className="flex flex-col items-center bg-light-bg border border-light-border rounded-2xl p-6"
              >
                <div className="w-28 h-28 mb-4 rounded-full skeleton-shimmer" />
                <div className="h-4 skeleton-shimmer rounded w-28 mb-2" />
                <div className="h-3 skeleton-shimmer rounded w-36" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-6">
            {members.map((member, index) => {
              const core = isCoreLeader(member.role);
              return (
                <motion.article
                  key={member.id}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.4, delay: Math.min(index * 0.04, 0.35), ease: EASE_PREMIUM }}
                  className={`group relative flex flex-col items-center rounded-2xl p-6 text-center transition-all duration-300 border ${
                    core
                      ? 'bg-gradient-to-b from-gold-soft/45 via-white to-white border-gold/40 shadow-card hover:shadow-card-hover hover:-translate-y-1'
                      : 'bg-light-bg/70 border-light-border hover:bg-white hover:border-navy-900/20 hover:shadow-card-hover hover:-translate-y-1'
                  }`}
                >
                  {core && (
                    <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-gold" aria-hidden="true" />
                  )}

                  <div
                    className={`w-28 h-28 mb-4 rounded-full overflow-hidden bg-white ring-4 transition-all duration-300 ${
                      core
                        ? 'ring-gold/50 group-hover:ring-gold'
                        : 'ring-white shadow-sm group-hover:ring-accent/30'
                    }`}
                  >
                    <img
                      src={member.image}
                      alt={member.name}
                      loading="lazy"
                      className="w-full h-full object-cover object-top scale-[1.18] group-hover:scale-[1.24] origin-center transition-transform duration-500"
                    />
                  </div>

                  <h3 className="text-base sm:text-lg font-bold text-navy-900 font-heading leading-snug">
                    {member.name}
                  </h3>
                  <p
                    className={`text-xs sm:text-sm font-semibold mt-1.5 leading-snug ${
                      core ? 'text-gold-dark' : 'text-accent'
                    }`}
                  >
                    {member.role}
                  </p>
                </motion.article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

export default OrganizationChart;
