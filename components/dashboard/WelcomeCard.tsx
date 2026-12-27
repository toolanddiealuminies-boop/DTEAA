import React from 'react';
import { User } from 'lucide-react';
import { Card, Badge } from '../ui';

interface WelcomeCardProps {
  userName: string;
  role?: string;
  status: 'pending' | 'verified' | 'rejected';
  profilePhoto?: string;
}

const WelcomeCard: React.FC<WelcomeCardProps> = ({
  userName,
  role = 'Alumni',
  status,
  profilePhoto,
}) => {
  const getStatusBadge = () => {
    switch (status) {
      case 'verified':
        return (
          <Badge variant="success" dot>
            Active Member
          </Badge>
        );
      case 'pending':
        return (
          <Badge variant="warning" dot>
            Pending Review
          </Badge>
        );
      case 'rejected':
        return (
          <Badge variant="error" dot>
            Action Required
          </Badge>
        );
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  return (
    <Card className="h-full flex flex-col justify-between bg-gradient-to-br from-navy-900 to-navy-800 text-white border-navy-700/70 shadow-navy">
      <div className="flex items-center gap-4">
        <div className="flex-shrink-0">
          {profilePhoto ? (
            <img
              src={profilePhoto}
              alt={userName}
              className="w-16 h-16 rounded-full object-cover ring-2 ring-gold-light/80 shadow-md"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-gold/20 ring-2 ring-gold/60 flex items-center justify-center">
              <User className="w-8 h-8 text-gold-light" />
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-gold-light">Welcome Back</p>
          <h2 className="text-xl font-extrabold font-heading truncate text-white mt-0.5">{userName}</h2>
          <p className="text-xs text-slate-300 mt-0.5">{role}</p>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-300 font-medium">Membership Status</span>
        {getStatusBadge()}
      </div>
    </Card>
  );
};

export default WelcomeCard;
