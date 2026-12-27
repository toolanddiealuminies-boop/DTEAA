import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Shield, Save, Eye, EyeOff, Check } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import type { UserData, PrivacySettings } from '../../types';

interface PrivacySettingsTabProps {
  userData: UserData;
  onUpdate: (privacy: PrivacySettings) => void;
}

const PrivacySettingsTab: React.FC<PrivacySettingsTabProps> = ({ userData, onUpdate }) => {
  const [privacy, setPrivacy] = useState<PrivacySettings>({
    showEmail: userData.privacy?.showEmail ?? true,
    showPhone: userData.privacy?.showPhone ?? false,
    showCompany: userData.privacy?.showCompany ?? false,
    showLocation: userData.privacy?.showLocation ?? false,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleToggle = (key: keyof PrivacySettings) => {
    setPrivacy((prev) => ({ ...prev, [key]: !prev[key] }));
    setSaved(false);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from('privacy_settings')
        .update({
          show_email: privacy.showEmail,
          show_phone: privacy.showPhone,
          show_company: privacy.showCompany,
          show_location: privacy.showLocation,
        })
        .eq('user_id', userData.id);

      if (error) throw error;

      onUpdate(privacy);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error('Error saving privacy settings:', err);
      alert('Failed to save privacy settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const toggleItems = [
    {
      key: 'showEmail' as keyof PrivacySettings,
      label: 'Email Address',
      description: 'Allow other alumni to see your email address in the directory',
    },
    {
      key: 'showPhone' as keyof PrivacySettings,
      label: 'Phone Number',
      description: 'Allow other alumni to see your phone number in the directory',
    },
    {
      key: 'showCompany' as keyof PrivacySettings,
      label: 'Company & Designation',
      description: 'Allow other alumni to see your current company and role',
    },
    {
      key: 'showLocation' as keyof PrivacySettings,
      label: 'Location',
      description: 'Allow other alumni to see your city and country',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-3xl mx-auto space-y-6"
    >
      <div className="flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-accent-soft border border-accent/20 flex items-center justify-center shrink-0">
          <Shield className="w-5 h-5 text-accent" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-navy-900 font-heading">Privacy Settings</h1>
          <p className="text-sm text-light-text-secondary">
            Control what information is visible to other alumni in the directory
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-light-border shadow-card overflow-hidden">
        <div className="px-6 py-4 border-b border-light-border bg-light-bg">
          <h3 className="font-bold text-navy-900 text-sm font-heading">Directory Visibility</h3>
          <p className="text-xs text-light-text-secondary mt-0.5">
            Your name, batch year, and profile photo are always visible in the directory.
          </p>
        </div>

        <div className="divide-y divide-light-border">
          {toggleItems.map((item) => {
            const visible = privacy[item.key];
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 p-5 sm:p-6 hover:bg-light-bg/60 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      visible
                        ? 'bg-success-bg border-success-border text-success'
                        : 'bg-light-surface border-light-border text-light-text-muted'
                    }`}
                  >
                    {visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-navy-900">{item.label}</p>
                    <p className="text-xs sm:text-sm text-light-text-secondary mt-0.5">{item.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={visible}
                  aria-label={`Toggle visibility for ${item.label}`}
                  onClick={() => handleToggle(item.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 ${
                    visible ? 'bg-navy-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      visible ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-xs text-light-text-muted">
          Changes take effect immediately in the alumni directory after saving.
        </p>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className={`inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm transition-all shadow-sm disabled:opacity-50 ${
            saved
              ? 'bg-success text-white'
              : 'bg-navy-900 text-white hover:bg-navy-800 hover:shadow-navy'
          }`}
        >
          {saving ? (
            'Saving...'
          ) : saved ? (
            <>
              <Check className="w-4 h-4" />
              Saved Successfully
            </>
          ) : (
            <>
              <Save className="w-4 h-4 text-gold-light" />
              Save Settings
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
};

export default PrivacySettingsTab;
