import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X, LogOut, ShieldCheck, LayoutDashboard, User } from 'lucide-react';

interface NavbarProps {
  onLoginClick: () => void;
  isLoggedIn?: boolean;
  isAdmin?: boolean;
  onLogout?: () => void;
  userName?: string;
  onAdminClick?: () => void;
  onHomeClick?: () => void;
  onViewGallery?: () => void;
  onViewAbout?: () => void;
  isLoginPage?: boolean;
  isRegistrationPage?: boolean;
  hideContact?: boolean;
  onDashboardClick?: () => void;
  activePage?: 'home' | 'about' | 'gallery' | 'login' | 'other';
}

const Navbar: React.FC<NavbarProps> = ({
  onLoginClick,
  isLoggedIn,
  isAdmin,
  onLogout,
  userName,
  onAdminClick,
  onHomeClick,
  onViewGallery,
  onViewAbout,
  isLoginPage,
  isRegistrationPage,
  hideContact,
  onDashboardClick,
  activePage,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 16);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });

    // Enforce light mode consistent with institutional design system
    document.documentElement.classList.remove('dark');
    try {
      localStorage.theme = 'light';
    } catch {
      // ignore storage errors
    }

    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks = [
    { name: 'Home', key: 'home', href: '#', onClick: onHomeClick },
    { name: 'About', key: 'about', href: '/about', onClick: onViewAbout },
    { name: 'Gallery', key: 'gallery', href: '/gallery', onClick: onViewGallery },
    { name: 'Contact', key: 'contact', href: '#footer' },
  ];

  let filteredLinks = navLinks;
  if (isRegistrationPage) {
    filteredLinks = [];
  } else if (isLoginPage) {
    filteredLinks = navLinks.filter((link) => link.name === 'Home' || link.name === 'Contact');
  } else if (hideContact) {
    filteredLinks = navLinks.filter((link) => link.name !== 'Contact');
  }

  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        isScrolled
          ? 'bg-white/95 backdrop-blur-md shadow-[0_4px_24px_-8px_rgba(11,31,58,0.12)] border-b border-light-border'
          : 'bg-white/88 backdrop-blur-md border-b border-light-border/70'
      }`}
    >
      {/* Subtle gold top hairline accent */}
      <div className="h-[2px] w-full bg-gradient-to-r from-navy-900 via-gold to-navy-900" aria-hidden="true" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-[74px] gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => onHomeClick && onHomeClick()}
            className="flex items-center gap-3 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl p-1 -ml-1"
            aria-label="DTEAA Home"
          >
            <div className="relative shrink-0">
              <img
                src="/dteaa_logo_light.png"
                alt="DTEAA Logo"
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover ring-2 ring-gold/40 group-hover:ring-gold transition-all"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-base sm:text-lg font-extrabold text-navy-900 font-heading leading-none tracking-tight">
                DTEAA
              </span>
              <span className="hidden sm:block text-[11px] font-medium text-light-text-muted tracking-wide mt-1 truncate">
                Dindigul Tool Engineering Alumni Association
              </span>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-1 lg:gap-2">
            {filteredLinks.map((link) => {
              const isActive = activePage === link.key;
              return (
                <a
                  key={link.name}
                  href={link.href}
                  onClick={(e) => {
                    if (link.onClick) {
                      e.preventDefault();
                      link.onClick();
                    }
                  }}
                  className={`relative px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    isActive
                      ? 'text-navy-900 bg-light-surface'
                      : 'text-light-text-secondary hover:text-navy-900 hover:bg-light-surface/70'
                  }`}
                >
                  {link.name}
                  {isActive && (
                    <motion.span
                      layoutId="publicNavIndicator"
                      className="absolute bottom-0.5 left-3.5 right-3.5 h-0.5 rounded-full bg-gold"
                    />
                  )}
                </a>
              );
            })}

            {isAdmin && (
              <button
                type="button"
                onClick={onAdminClick}
                className="ml-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold text-gold-dark bg-gold-soft border border-gold/30 hover:bg-gold/15 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Admin
              </button>
            )}

            <div className="h-6 w-px bg-light-border mx-2" aria-hidden="true" />

            {isLoggedIn ? (
              <div className="flex items-center gap-2.5">
                {!isAdmin && onDashboardClick && (
                  <button
                    type="button"
                    onClick={onDashboardClick}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-accent-soft text-accent border border-accent/20 hover:bg-accent hover:text-white transition-all"
                  >
                    <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                    Dashboard
                  </button>
                )}
                {userName && (
                  <span className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface text-xs font-semibold text-navy-900 border border-light-border">
                    <User className="w-3.5 h-3.5 text-navy-600" aria-hidden="true" />
                    <span className="max-w-[110px] truncate">{userName}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-error-text border border-error-border bg-error-bg/70 hover:bg-error-bg transition-colors"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onLoginClick}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-navy-900 text-white text-sm font-semibold shadow-sm hover:bg-navy-800 hover:shadow-navy active:scale-[0.98] transition-all"
              >
                Member Login
              </button>
            )}
          </nav>

          {/* Mobile Menu Toggle */}
          <div className="md:hidden flex items-center gap-2">
            {!isLoggedIn && !isLoginPage && !isRegistrationPage && (
              <button
                type="button"
                onClick={onLoginClick}
                className="px-3.5 py-2 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800 transition-colors"
              >
                Login
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={isMobileMenuOpen}
              className="p-2 rounded-xl text-navy-900 hover:bg-light-surface border border-light-border transition-colors"
            >
              {isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="md:hidden fixed inset-0 top-[76px] bg-navy-950/35 backdrop-blur-[2px] z-40"
            />
            <motion.nav
              aria-label="Mobile"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
              className="md:hidden relative z-50 bg-white border-b border-light-border shadow-xl"
            >
              <div className="px-4 py-4 space-y-1.5">
                {filteredLinks.map((link) => {
                  const isActive = activePage === link.key;
                  return (
                    <a
                      key={link.name}
                      href={link.href}
                      onClick={(e) => {
                        if (link.onClick) {
                          e.preventDefault();
                          link.onClick();
                        }
                        setIsMobileMenuOpen(false);
                      }}
                      className={`flex items-center justify-between px-4 py-3 rounded-xl text-sm font-semibold transition-colors ${
                        isActive
                          ? 'bg-navy-900 text-white'
                          : 'text-light-text-primary hover:bg-light-surface'
                      }`}
                    >
                      <span>{link.name}</span>
                      {isActive && <span className="w-2 h-2 rounded-full bg-gold-light" />}
                    </a>
                  );
                })}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      onAdminClick && onAdminClick();
                    }}
                    className="w-full flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-gold-soft text-gold-dark border border-gold/30"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Admin Command Center
                  </button>
                )}

                <div className="pt-3 mt-3 border-t border-light-border space-y-2">
                  {isLoggedIn ? (
                    <>
                      {userName && (
                        <div className="px-4 py-1 text-xs text-light-text-muted font-medium">
                          Signed in as <span className="text-navy-900 font-semibold">{userName}</span>
                        </div>
                      )}
                      {!isAdmin && onDashboardClick && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onDashboardClick();
                          }}
                          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-navy-900 text-white font-semibold text-sm"
                        >
                          <LayoutDashboard className="w-4 h-4" />
                          Go to Dashboard
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          onLogout && onLogout();
                        }}
                        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-error-border bg-error-bg text-error-text font-semibold text-sm"
                      >
                        <LogOut className="w-4 h-4" />
                        Logout
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        onLoginClick();
                      }}
                      className="w-full py-3 rounded-xl bg-navy-900 text-white font-semibold text-sm shadow-sm hover:bg-navy-800 transition-colors"
                    >
                      Member Login
                    </button>
                  )}
                </div>
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>
    </motion.header>
  );
};

export default Navbar;
