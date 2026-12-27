import React from 'react';
import { Users, Calendar, User, ChevronRight } from 'lucide-react';
import { Card } from '../ui';

interface QuickActionsCardProps {
  onViewDirectory: () => void;
  onViewEvents: () => void;
  onViewProfile: () => void;
}

const QuickActionsCard: React.FC<QuickActionsCardProps> = ({
  onViewDirectory,
  onViewEvents,
  onViewProfile,
}) => {
  const actions = [
    {
      label: 'Alumni Directory',
      subtitle: 'Connect with batchmates',
      icon: <Users className="w-4 h-4" />,
      onClick: onViewDirectory,
    },
    {
      label: 'Upcoming Events',
      subtitle: 'View reunions & meetups',
      icon: <Calendar className="w-4 h-4" />,
      onClick: onViewEvents,
    },
    {
      label: 'My Profile & ID',
      subtitle: 'Download Digital ID card',
      icon: <User className="w-4 h-4" />,
      onClick: onViewProfile,
    },
  ];

  return (
    <Card className="h-full flex flex-col">
      <h3 className="text-base font-bold text-navy-900 font-heading mb-4">Quick Actions</h3>
      <div className="flex flex-col gap-2.5 flex-1 justify-center">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={action.onClick}
            className="group w-full flex items-center gap-3 p-3 rounded-xl bg-light-bg border border-light-border hover:bg-white hover:border-navy-900/25 hover:shadow-sm transition-all text-left"
          >
            <div className="w-9 h-9 rounded-lg bg-white border border-light-border text-navy-900 group-hover:bg-navy-900 group-hover:text-gold-light group-hover:border-navy-900 flex items-center justify-center shrink-0 transition-colors">
              {action.icon}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-navy-900 leading-tight">{action.label}</p>
              <p className="text-xs text-light-text-muted truncate">{action.subtitle}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-light-text-muted group-hover:text-navy-900 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        ))}
      </div>
    </Card>
  );
};

export default QuickActionsCard;
