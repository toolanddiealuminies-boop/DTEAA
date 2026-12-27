import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X, LogOut, User, ChevronDown, Home } from 'lucide-react';

interface DashboardNavbarProps {
  userName: string;
  profilePhoto?: string;
  activeTab: 'dashboard' | 'directory' | 'events' | 'profile' | 'privacy';
  onTabChange: (tab: 'dashboard' | 'directory' | 'events' | 'profile' | 'privacy') => void;
  onLogout: () => void;
  onHomeClick?: () => void;
}

const DashboardNavbar: React.FC<DashboardNavbarProps> = ({
  userName,
  profilePhoto,
  activeTab,
  onTabChange,
  onLogout,
  onHomeClick,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 16);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navLinks = [
    { name: 'Dashboard', tab: 'dashboard' as const },
    { name: 'Directory', tab: 'directory' as const },
    { name: 'Events', tab: 'events' as const },
    { name: 'Profile', tab: 'profile' as const },
    { name: 'Privacy', tab: 'privacy' as const },
  ];

  return (
    <motion.header
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.35 }}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        isScrolled
          ? 'bg-white/95 backdrop-blur-md shadow-[0_4px_20px_-8px_rgba(11,31,58,0.12)] border-b border-light-border'
          : 'bg-white/92 backdrop-blur-md border-b border-light-border'
      }`}
    >
      <div className="h-[2px] w-full bg-gradient-to-r from-navy-900 via-gold to-navy-900" aria-hidden="true" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex justify-between items-center gap-4">
        {/* Brand */}
        <button
          type="button"
          onClick={onHomeClick}
          className="flex items-center gap-3 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl p-1 -ml-1"
        >
          <img
            src="/dteaa_logo_light.png"
            alt="DTEAA Logo"
            className="w-10 h-10 rounded-full object-cover ring-2 ring-gold/40 group-hover:ring-gold transition-all"
          />
          <div className="text-left">
            <span className="block text-base sm:text-lg font-extrabold text-navy-900 font-heading leading-none">
              DTEAA
            </span>
            <span className="hidden lg:block text-[10px] font-bold text-gold-dark uppercase tracking-[0.1em] mt-1">
              Member Portal
            </span>
          </div>
        </button>

        {/* Desktop Nav Tabs */}
        <nav aria-label="Dashboard Navigation" className="hidden md:flex items-center gap-1 bg-light-surface p-1 rounded-xl border border-light-border/80">
          {onHomeClick && (
            <button
              type="button"
              onClick={onHomeClick}
              className="px-3 py-2 rounded-lg text-sm font-medium text-light-text-secondary hover:text-navy-900 transition-colors flex items-center gap-1.5"
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Home</span>
            </button>
          )}
          {navLinks.map((link) => {
            const active = activeTab === link.tab;
            return (
              <button
                key={link.tab}
                type="button"
                onClick={() => onTabChange(link.tab)}
                className={`relative px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  active ? 'text-white' : 'text-light-text-secondary hover:text-navy-900'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeDashboardTab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-navy-900 shadow-sm"
                  />
                )}
                <span className="relative z-10">{link.name}</span>
              </button>
            );
          })}
        </nav>

        {/* User Dropdown - Desktop */}
        <div className="hidden md:block relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-full border border-light-border bg-white hover:bg-light-bg transition-colors"
          >
            {profilePhoto ? (
              <img
                src={profilePhoto}
                alt={userName}
                className="w-8 h-8 rounded-full object-cover ring-2 ring-gold/40"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-navy-900 text-gold-light flex items-center justify-center">
                <User className="w-4 h-4" />
              </div>
            )}
            <span className="text-sm font-semibold text-navy-900 max-w-[120px] truncate">{userName}</span>
            <ChevronDown
              className={`w-4 h-4 text-light-text-muted transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`}
            />
          </button>

          <AnimatePresence>
            {isDropdownOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-card-hover border border-light-border py-1.5 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => {
                    onTabChange('profile');
                    setIsDropdownOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm font-medium text-navy-900 hover:bg-light-surface flex items-center gap-2.5"
                >
                  <User className="w-4 h-4 text-accent" />
                  My Profile
                </button>
                <hr className="my-1 border-light-border" />
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    setIsDropdownOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm font-semibold text-error-text hover:bg-error-bg flex items-center gap-2.5"
                >
                  <LogOut className="w-4 h-4" />
                  Logout
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile Controls */}
        <div className="md:hidden flex items-center gap-2.5">
          {profilePhoto ? (
            <img
              src={profilePhoto}
              alt={userName}
              className="w-8 h-8 rounded-full object-cover ring-2 ring-gold/40"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-navy-900 text-gold-light flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
          )}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="p-2 rounded-xl border border-light-border text-navy-900 hover:bg-light-surface transition-colors"
          >
            {isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="md:hidden bg-white border-t border-light-border overflow-hidden shadow-xl"
          >
            <div className="flex flex-col p-4 space-y-1.5">
              <div className="px-3 py-1.5 text-xs text-light-text-muted">
                Signed in as <span className="font-bold text-navy-900">{userName}</span>
              </div>
              <hr className="border-light-border my-1" />
              {onHomeClick && (
                <button
                  type="button"
                  onClick={() => {
                    onHomeClick();
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full text-left px-4 py-3 rounded-xl text-sm font-semibold text-navy-900 hover:bg-light-surface flex items-center gap-2"
                >
                  <Home className="w-4 h-4 text-accent" />
                  Home
                </button>
              )}
              {navLinks.map((link) => (
                <button
                  key={link.tab}
                  type="button"
                  onClick={() => {
                    onTabChange(link.tab);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full text-left px-4 py-3 rounded-xl text-sm font-semibold transition-all ${
                    activeTab === link.tab
                      ? 'bg-navy-900 text-white'
                      : 'text-light-text-primary hover:bg-light-surface'
                  }`}
                >
                  {link.name}
                </button>
              ))}
              <hr className="border-light-border my-1" />
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onLogout();
                }}
                className="w-full py-3 rounded-xl border border-error-border bg-error-bg text-error-text font-semibold text-sm flex items-center justify-center gap-2"
              >
                <LogOut size={16} />
                Logout
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
};

export default DashboardNavbar;
