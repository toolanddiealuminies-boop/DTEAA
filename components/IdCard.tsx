import React, { useState, useRef } from 'react';
import { Download, RotateCw, Award } from 'lucide-react';
import type { UserData } from '../types';

interface IdCardProps {
  userData: UserData;
}

const IdCard: React.FC<IdCardProps> = ({ userData }) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const formatAddress = () => {
    const parts = [
      userData.contact.presentAddress?.city,
      userData.contact.presentAddress?.state,
      userData.contact.presentAddress?.country,
    ].filter(Boolean);

    const addressText = parts.join(', ');
    return userData.contact.presentAddress?.pincode
      ? `${addressText} - ${userData.contact.presentAddress.pincode}`
      : addressText;
  };

  const handleFlip = () => {
    setIsFlipped(!isFlipped);
  };

  const handleDownload = async () => {
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;

      const cardWidth = 420;
      const cardHeight = 262;
      const gap = 48;
      const scale = 2;

      canvas.width = (cardWidth * 2 + gap) * scale;
      canvas.height = (cardHeight + 56) * scale;
      ctx.scale(scale, scale);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Ivory background
      ctx.fillStyle = '#F8F9FB';
      ctx.fillRect(0, 0, cardWidth * 2 + gap, cardHeight + 56);

      const roundRect = (x: number, y: number, width: number, height: number, radius: number) => {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + width, y, x + width, y + height, radius);
        ctx.arcTo(x + width, y + height, x, y + height, radius);
        ctx.arcTo(x, y + height, x, y, radius);
        ctx.arcTo(x, y, x + width, y, radius);
        ctx.closePath();
      };

      // FRONT CARD — Deep Navy with Heritage Gold Trim
      const frontGrad = ctx.createLinearGradient(0, 0, cardWidth, cardHeight);
      frontGrad.addColorStop(0, '#0B1F3A');
      frontGrad.addColorStop(0.6, '#132B4F');
      frontGrad.addColorStop(1, '#071426');

      ctx.save();
      roundRect(10, 10, cardWidth - 20, cardHeight - 20, 16);
      ctx.fillStyle = frontGrad;
      ctx.shadowColor = 'rgba(11, 31, 58, 0.28)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.fill();
      ctx.restore();

      // Gold border trim
      ctx.save();
      roundRect(10, 10, cardWidth - 20, cardHeight - 20, 16);
      ctx.strokeStyle = '#C89B3C';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Subtle concentric rings
      ctx.save();
      ctx.globalAlpha = 0.1;
      ctx.strokeStyle = '#E5B94E';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cardWidth - 55, 52, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cardWidth - 55, 52, 74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Gold header stripe
      ctx.save();
      ctx.fillStyle = '#E5B94E';
      ctx.fillRect(10, 10, cardWidth - 20, 5);
      ctx.restore();

      // Logo
      const logo = new Image();
      logo.crossOrigin = 'anonymous';
      await new Promise<void>((resolve) => {
        logo.onload = () => {
          const logoSize = 46;
          const logoX = 28;
          const logoY = 26;

          ctx.save();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2 + 2, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#C89B3C';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(logoX + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(logo, logoX, logoY, logoSize, logoSize);
          ctx.restore();
          resolve();
        };
        logo.onerror = () => resolve();
        logo.src = '/logo/dteaa_logo.jpeg';
      });

      // Header Text
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.font = 'bold 17px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillText('Dindigul Tool Engineering', 88, 46);
      ctx.fillStyle = '#E5B94E';
      ctx.font = 'bold 12px Inter, Arial, sans-serif';
      ctx.fillText('ALUMNI ASSOCIATION  •  OFFICIAL MEMBER', 88, 64);

      // Member Box
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = 'rgba(200, 155, 60, 0.35)';
      ctx.lineWidth = 1;
      roundRect(28, 90, cardWidth - 56, 108, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const photoSize = 72;
      const photoX = 44;
      const photoY = 108;

      const drawPhotoPlaceholder = () => {
        ctx.save();
        ctx.fillStyle = 'rgba(229, 185, 78, 0.18)';
        ctx.beginPath();
        ctx.arc(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#E5B94E';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        const initials = (userData.personal.firstName?.charAt(0) || '') + (userData.personal.lastName?.charAt(0) || '');
        ctx.fillStyle = '#E5B94E';
        ctx.font = 'bold 24px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(initials, photoX + photoSize / 2, photoY + photoSize / 2 + 8);
        ctx.restore();
      };

      if (userData.personal.profilePhoto) {
        try {
          const img = new Image();
          if (!userData.personal.profilePhoto.startsWith('data:')) {
            img.crossOrigin = 'anonymous';
          }
          await new Promise<void>((resolve) => {
            img.onload = () => {
              ctx.save();
              ctx.beginPath();
              ctx.arc(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
              ctx.clip();
              ctx.drawImage(img, photoX, photoY, photoSize, photoSize);
              ctx.restore();
              ctx.strokeStyle = '#E5B94E';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 0, Math.PI * 2);
              ctx.stroke();
              resolve();
            };
            img.onerror = () => {
              drawPhotoPlaceholder();
              resolve();
            };
            img.src = userData.personal.profilePhoto;
          });
        } catch {
          drawPhotoPlaceholder();
        }
      } else {
        drawPhotoPlaceholder();
      }

      // Details
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.font = 'bold 18px "Plus Jakarta Sans", Arial, sans-serif';
      const fullName = `${userData.personal.firstName} ${userData.personal.lastName}`;
      ctx.fillText(fullName, 134, 130);

      ctx.fillStyle = '#E5B94E';
      ctx.font = 'bold 13px Inter, Arial, sans-serif';
      ctx.fillText(userData.title || 'Alumni', 134, 151);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '12px Inter, Arial, sans-serif';
      ctx.fillText(`Batch of ${userData.personal.passOutYear || '—'}`, 134, 170);

      // ID Strip
      ctx.save();
      ctx.fillStyle = '#C89B3C';
      roundRect(28, 212, cardWidth - 56, 28, 8);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#071426';
      ctx.textAlign = 'center';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(`ID: ${userData.alumniId || '—'}`, cardWidth / 2, 231);

      // BACK CARD
      const backX = cardWidth + gap;
      const backGrad = ctx.createLinearGradient(backX, 0, backX + cardWidth, cardHeight);
      backGrad.addColorStop(0, '#071426');
      backGrad.addColorStop(1, '#132B4F');

      ctx.save();
      roundRect(backX + 10, 10, cardWidth - 20, cardHeight - 20, 16);
      ctx.fillStyle = backGrad;
      ctx.shadowColor = 'rgba(11, 31, 58, 0.28)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.fill();
      ctx.restore();

      ctx.save();
      roundRect(backX + 10, 10, cardWidth - 20, cardHeight - 20, 16);
      ctx.strokeStyle = '#C89B3C';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#E5B94E';
      ctx.textAlign = 'center';
      ctx.font = 'bold 13px Inter, Arial, sans-serif';
      ctx.fillText('RESIDENTIAL ADDRESS', backX + cardWidth / 2, 50);

      ctx.strokeStyle = '#C89B3C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(backX + cardWidth / 2 - 42, 60);
      ctx.lineTo(backX + cardWidth / 2 + 42, 60);
      ctx.stroke();

      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.strokeStyle = 'rgba(200,155,60,0.35)';
      ctx.lineWidth = 1.5;
      roundRect(backX + 32, 80, cardWidth - 64, 118, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const address = formatAddress() || 'Address not provided';
      ctx.fillStyle = '#F1F5F9';
      ctx.font = '14px Inter, Arial, sans-serif';
      ctx.textAlign = 'left';

      const maxWidth = cardWidth - 96;
      const lineHeight = 22;
      const words = address.split(' ');
      let line = '';
      let y = 114;

      for (let i = 0; i < words.length; i++) {
        const testLine = line + words[i] + ' ';
        if (ctx.measureText(testLine).width > maxWidth && i > 0) {
          ctx.fillText(line.trim(), backX + 48, y);
          line = words[i] + ' ';
          y += lineHeight;
        } else {
          line = testLine;
        }
      }
      if (line.trim()) ctx.fillText(line.trim(), backX + 48, y);

      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'center';
      ctx.font = '11px Inter, Arial, sans-serif';
      ctx.fillText('Reg. No: SRG/DINDUGUL/56/2025  •  contact@dteaa.com', backX + cardWidth / 2, 224);

      // Labels below cards
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 12px Inter, Arial, sans-serif';
      ctx.fillText('FRONT SIDE', cardWidth / 2, cardHeight + 36);
      ctx.fillText('BACK SIDE', backX + cardWidth / 2, cardHeight + 36);

      const link = document.createElement('a');
      link.download = `${userData.personal.firstName}_${userData.personal.lastName}_Alumni_ID.png`;
      link.href = canvas.toDataURL('image/png', 1.0);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Download failed:', error);
      alert('Failed to generate ID card. Please try again.');
    }
  };

  return (
    <div className="w-full max-w-[440px] mx-auto">
      <div ref={cardRef} className="w-full" style={{ perspective: '1200px' }}>
        <div
          className="relative w-full h-[270px] transition-transform duration-700 cursor-pointer"
          onClick={handleFlip}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleFlip();
            }
          }}
          aria-label="Flip Digital Alumni ID Card"
          style={{
            transformStyle: 'preserve-3d',
            transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
          }}
        >
          {/* Front Side — Deep Navy + Heritage Gold */}
          <div
            className="absolute inset-0 w-full h-full rounded-2xl shadow-navy overflow-hidden border-2 border-gold/80"
            style={{ backfaceVisibility: 'hidden' }}
          >
            <div className="relative h-full bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 p-5 flex flex-col justify-between text-white">
              {/* Gold top stripe */}
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-gold via-gold-light to-gold" />

              {/* Decorative concentric rings */}
              <div className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full border border-gold-light/15" />
              <div className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full border border-gold-light/10" />

              {/* Header */}
              <div className="relative flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-white ring-2 ring-gold/70 overflow-hidden shrink-0">
                  <img
                    src="/logo/dteaa_logo.jpeg"
                    alt="DTEAA Logo"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-white text-sm sm:text-base font-extrabold font-heading leading-tight truncate">
                    Dindigul Tool Engineering
                  </h3>
                  <p className="text-gold-light text-[10px] sm:text-[11px] font-bold tracking-[0.1em] uppercase mt-0.5 truncate">
                    Alumni Association • Official Member
                  </p>
                </div>
                <Award className="w-5 h-5 text-gold-light/80 shrink-0 hidden sm:block" aria-hidden="true" />
              </div>

              {/* Member Info */}
              <div className="relative bg-white/8 backdrop-blur-sm border border-gold/30 rounded-xl p-3.5 flex items-center gap-3.5">
                {userData.personal.profilePhoto ? (
                  <img
                    src={userData.personal.profilePhoto}
                    alt={`${userData.personal.firstName} ${userData.personal.lastName}`}
                    className="w-16 h-16 rounded-full object-cover ring-2 ring-gold-light shadow-lg shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-gold/20 ring-2 ring-gold-light flex items-center justify-center shrink-0">
                    <span className="text-gold-light text-xl font-bold">
                      {(userData.personal.firstName?.charAt(0) || '') + (userData.personal.lastName?.charAt(0) || '')}
                    </span>
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <h2 className="text-white text-base sm:text-lg font-extrabold font-heading leading-tight truncate">
                    {userData.personal.firstName} {userData.personal.lastName}
                  </h2>
                  <p className="text-gold-light text-xs font-bold mt-1">{userData.title || 'Alumni'}</p>
                  <p className="text-slate-300 text-xs mt-0.5">Batch of {userData.personal.passOutYear || '—'}</p>
                </div>
              </div>

              {/* ID Readout Bar */}
              <div className="relative bg-gradient-to-r from-gold to-gold-light text-navy-950 rounded-xl py-2 px-4 flex items-center justify-between shadow-sm">
                <span className="text-[10px] font-extrabold uppercase tracking-wider">Alumni ID</span>
                <span className="font-mono font-extrabold text-sm tracking-wider">{userData.alumniId || '—'}</span>
              </div>
            </div>
          </div>

          {/* Back Side */}
          <div
            className="absolute inset-0 w-full h-full rounded-2xl shadow-navy overflow-hidden border-2 border-gold/80"
            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
          >
            <div className="relative bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 p-6 h-full flex flex-col justify-between text-white">
              <div className="text-center">
                <h3 className="text-gold-light text-xs font-bold uppercase tracking-[0.14em] mb-2">
                  Residential Address
                </h3>
                <div className="w-16 h-0.5 bg-gold mx-auto rounded-full" />
              </div>

              <div className="bg-white/8 backdrop-blur-sm rounded-xl p-5 border border-gold/30 text-center">
                <p className="text-slate-100 text-sm sm:text-base leading-relaxed">
                  {formatAddress() || 'Address not provided'}
                </p>
              </div>

              <div className="text-center space-y-1">
                <p className="text-[11px] font-mono text-slate-300">
                  Reg. No: SRG/DINDUGUL/56/2025
                </p>
                <p className="text-[11px] text-slate-400">
                  contact@dteaa.com • Tap card to flip back
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleFlip}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-light-surface border border-light-border text-navy-900 font-semibold text-sm hover:bg-slate-200/70 transition-colors"
        >
          <RotateCw className="w-4 h-4" />
          <span>{isFlipped ? 'Show Front' : 'Flip Card'}</span>
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-sm shadow-sm hover:shadow-navy transition-all"
        >
          <Download className="w-4 h-4 text-gold-light" />
          <span>Download PNG</span>
        </button>
      </div>
      <p className="text-xs text-light-text-muted text-center mt-2.5">
        Click card to flip • Download saves both front and back sides
      </p>
    </div>
  );
};

export default IdCard;
