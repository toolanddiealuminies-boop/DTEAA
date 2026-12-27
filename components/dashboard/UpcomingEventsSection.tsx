import React from 'react';
import { Calendar, MapPin, ArrowRight, CheckCircle, Clock, Heart } from 'lucide-react';
import { Card, Button, EmptyState, Badge } from '../ui';

export interface Event {
  id: string;
  title: string;
  date: string;
  location: string;
  description?: string;
  registrationStatus?: 'pending' | 'approved' | 'rejected' | null;
}

interface UpcomingEventsSectionProps {
  events: Event[];
  onViewDetails: (eventId: string) => void;
  onBrowseAll: () => void;
  onSponsorClick: (eventId: string) => void;
}

const formatDate = (dateString: string): { day: string; month: string; year: string } => {
  const date = new Date(dateString);
  return {
    day: date.getDate().toString().padStart(2, '0'),
    month: date.toLocaleString('default', { month: 'short' }).toUpperCase(),
    year: date.getFullYear().toString(),
  };
};

const EventCard: React.FC<{
  event: Event;
  onViewDetails: () => void;
  onSponsorClick?: (eventId: string) => void;
}> = ({ event, onViewDetails, onSponsorClick }) => {
  const { day, month } = formatDate(event.date);

  const renderStatus = () => {
    if (!event.registrationStatus) return null;

    if (event.registrationStatus === 'approved') {
      return (
        <Badge variant="success">
          <CheckCircle className="w-3 h-3 mr-1" /> Registered
        </Badge>
      );
    }
    if (event.registrationStatus === 'pending') {
      return (
        <Badge variant="warning">
          <Clock className="w-3 h-3 mr-1" /> Pending Approval
        </Badge>
      );
    }
    return null;
  };

  return (
    <div className="flex flex-col sm:flex-row gap-4 p-4 bg-light-bg rounded-xl border border-light-border hover:bg-white hover:border-navy-900/20 hover:shadow-sm transition-all">
      <div className="flex flex-1 gap-4 min-w-0">
        <div className="flex-shrink-0 w-14 h-14 bg-navy-900 rounded-xl flex flex-col items-center justify-center text-white shadow-sm">
          <span className="text-lg font-extrabold leading-none tabular-nums">{day}</span>
          <span className="text-[10px] text-gold-light font-bold tracking-wider mt-0.5">{month}</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h4 className="font-bold text-navy-900 font-heading truncate max-w-full">{event.title}</h4>
            {renderStatus()}
          </div>
          <div className="flex items-center gap-1.5 text-xs sm:text-sm text-light-text-secondary">
            <MapPin className="w-3.5 h-3.5 text-accent flex-shrink-0" />
            <span className="truncate">{event.location}</span>
          </div>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto sm:self-center">
        <Button
          variant="gold"
          size="sm"
          onClick={() => onSponsorClick && onSponsorClick(event.id)}
          icon={<Heart className="w-3.5 h-3.5" />}
          className="w-full sm:w-auto flex-shrink-0"
        >
          Sponsor
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onViewDetails}
          iconRight={!event.registrationStatus ? <ArrowRight className="w-3.5 h-3.5" /> : undefined}
          className="w-full sm:w-auto flex-shrink-0"
        >
          {event.registrationStatus ? 'View Details' : 'View'}
        </Button>
      </div>
    </div>
  );
};

const UpcomingEventsSection: React.FC<UpcomingEventsSectionProps> = ({
  events,
  onViewDetails,
  onBrowseAll,
  onSponsorClick,
}) => {
  const displayEvents = events.slice(0, 3);

  return (
    <Card className="w-full">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <h3 className="text-lg font-bold text-navy-900 font-heading">Upcoming Events</h3>
          <p className="text-xs sm:text-sm text-light-text-secondary">
            Stay connected with your alumni network
          </p>
        </div>
        {events.length > 0 && (
          <Button variant="outline" size="sm" onClick={onBrowseAll}>
            View All
          </Button>
        )}
      </div>

      {displayEvents.length === 0 ? (
        <EmptyState
          icon={<Calendar className="w-7 h-7" />}
          title="No upcoming events"
          description="Check back later for new events from your alumni network."
          actionLabel="Browse All Events"
          onAction={onBrowseAll}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {displayEvents.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onViewDetails={() => onViewDetails(event.id)}
              onSponsorClick={onSponsorClick}
            />
          ))}
        </div>
      )}
    </Card>
  );
};

export default UpcomingEventsSection;
