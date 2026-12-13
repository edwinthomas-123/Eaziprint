import React, { useState } from 'react';

export type EaziPose = 
  | 'avatar'
  | 'welcome'
  | 'guide'
  | 'thinking'
  | 'success'
  | 'support'
  | 'error'
  | 'tip'
  | 'order'
  | 'payment'
  | 'printer'
  | 'empty'
  | 'store';

interface EaziMascotProps {
  pose?: EaziPose;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | number;
  className?: string;
  animate?: boolean;
  alt?: string;
  imageSrc?: string;
}

const sizeMap = {
  xs: 18,
  sm: 24,
  md: 32,
  lg: 48,
  xl: 72,
  '2xl': 100,
};

/**
 * EaziMascot renders Eazi, the official 3D CGI virtual assistant of EaziPrints.
 * Matches his iconic look:
 * - Voluminous wavy textured dark brown hair
 * - Warm dark brown expressive eyes with specular highlights
 * - Cheerful, friendly open smile & peach skin tone
 * - Royal blue zip hoodie with white drawstrings & EaziPrints chest branding
 * Supports all expressive poses requested.
 */
export const EaziMascot: React.FC<EaziMascotProps> = ({
  pose = 'avatar',
  size = 'md',
  className = '',
  animate = true,
  alt = 'Eazi - EaziPrints Assistant',
  imageSrc,
}) => {
  const pixelSize = typeof size === 'number' ? size : sizeMap[size] || 64;
  const [imgError, setImgError] = useState(false);

  // Use the official permanent mascot image asset
  const effectiveSrc = imageSrc || (pose === 'avatar' ? '/eazi-avatar.png' : '/eazi-mascot.png');

  if (!imgError) {
    return (
      <img
        src={effectiveSrc}
        alt={alt}
        width={pixelSize}
        height={pixelSize}
        onError={() => setImgError(true)}
        className={`object-contain select-none transition-transform duration-200 ${animate ? 'hover:scale-105' : ''} ${className}`}
        style={{ width: pixelSize, height: pixelSize }}
      />
    );
  }

  // Base head vector used across avatar and body poses
  const renderEaziHead = (scale = 1, offsetX = 0, offsetY = 0, expression: 'happy' | 'smile' | 'thinking' | 'wink' | 'concerned' = 'smile') => {
    return (
      <g transform={`translate(${offsetX}, ${offsetY}) scale(${scale})`}>
        {/* Soft Shadow behind head */}
        <ellipse cx="100" cy="106" rx="42" ry="46" fill="rgba(15, 23, 42, 0.12)" filter="blur(3px)" />

        {/* Neck */}
        <path d="M88 120 L88 144 C88 148 112 148 112 144 L112 120 Z" fill="#e29b7c" />
        <path d="M88 122 C94 130 106 130 112 122 Z" fill="#cf8667" opacity="0.6" />

        {/* Ears */}
        <g id="ears">
          {/* Left Ear */}
          <path d="M58 92 C54 84 56 104 64 106 C66 104 65 96 58 92 Z" fill="#f6b896" />
          <path d="M60 94 C58 89 59 101 64 102" fill="none" stroke="#d9896b" strokeWidth="1.5" strokeLinecap="round" />
          
          {/* Right Ear */}
          <path d="M142 92 C146 84 144 104 136 106 C134 104 135 96 142 92 Z" fill="#f6b896" />
          <path d="M140 94 C142 89 141 101 136 102" fill="none" stroke="#d9896b" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        {/* Face Shape */}
        <path
          d="M62 86 C60 65 74 58 100 58 C126 58 140 65 138 86 C136 112 124 130 100 130 C76 130 64 112 62 86 Z"
          fill="url(#eaziSkinGradient)"
        />

        {/* Rosy Cheeks */}
        <ellipse cx="73" cy="98" rx="8" ry="4.5" fill="#f87171" opacity="0.25" filter="blur(1px)" />
        <ellipse cx="127" cy="98" rx="8" ry="4.5" fill="#f87171" opacity="0.25" filter="blur(1px)" />

        {/* Nose */}
        <path d="M99 90 C96 95 97 97 100 97 C103 97 104 95 101 90" fill="#e8987b" />
        <ellipse cx="100" cy="95.5" rx="3.5" ry="1.8" fill="#df8b6d" />

        {/* Eyebrows */}
        {expression === 'concerned' ? (
          <g>
            <path d="M68 76 C74 72 82 74 86 78" fill="none" stroke="#372418" strokeWidth="3" strokeLinecap="round" />
            <path d="M132 76 C126 72 118 74 114 78" fill="none" stroke="#372418" strokeWidth="3" strokeLinecap="round" />
          </g>
        ) : expression === 'thinking' ? (
          <g>
            <path d="M68 74 C74 71 82 72 86 76" fill="none" stroke="#372418" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M114 72 C120 70 128 73 132 77" fill="none" stroke="#372418" strokeWidth="3.2" strokeLinecap="round" />
          </g>
        ) : (
          <g>
            <path d="M68 73 C75 70 82 72 86 76" fill="none" stroke="#372418" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M132 73 C125 70 118 72 114 76" fill="none" stroke="#372418" strokeWidth="3.2" strokeLinecap="round" />
          </g>
        )}

        {/* Eyes */}
        <g id="eyes">
          {/* Left Eye */}
          <ellipse cx="77" cy="85" rx="8.5" ry="10" fill="#ffffff" />
          <ellipse cx="77.5" cy="85" rx="6.5" ry="8" fill="#3b2314" />
          <circle cx="77.5" cy="85" r="4" fill="#1c0f08" />
          {/* Catchlight Speculars */}
          <circle cx="75" cy="82" r="2.2" fill="#ffffff" />
          <circle cx="79.5" cy="87.5" r="1.1" fill="#ffffff" />
          {/* Eyelid curve */}
          <path d="M68 83 C72 78 82 78 86 83" fill="none" stroke="#3d2112" strokeWidth="1.8" strokeLinecap="round" />

          {/* Right Eye */}
          {expression === 'wink' ? (
            <path d="M114 86 C119 92 127 92 132 86" fill="none" stroke="#3d2112" strokeWidth="2.5" strokeLinecap="round" />
          ) : (
            <>
              <ellipse cx="123" cy="85" rx="8.5" ry="10" fill="#ffffff" />
              <ellipse cx="122.5" cy="85" rx="6.5" ry="8" fill="#3b2314" />
              <circle cx="122.5" cy="85" r="4" fill="#1c0f08" />
              {/* Catchlight Speculars */}
              <circle cx="120" cy="82" r="2.2" fill="#ffffff" />
              <circle cx="124.5" cy="87.5" r="1.1" fill="#ffffff" />
              <path d="M114 83 C118 78 128 78 132 83" fill="none" stroke="#3d2112" strokeWidth="1.8" strokeLinecap="round" />
            </>
          )}
        </g>

        {/* Mouth */}
        {expression === 'happy' || expression === 'smile' ? (
          <g id="open-smile">
            <path
              d="M84 105 C88 118 112 118 116 105 C116 105 100 106 84 105 Z"
              fill="#991b1b"
            />
            {/* Upper Teeth */}
            <path
              d="M86 105.5 C92 108 108 108 114 105.5 C114 105.5 100 106 86 105.5 Z"
              fill="#ffffff"
            />
            {/* Tongue */}
            <path
              d="M93 114 C96 110 104 110 107 114 C104 116 96 116 93 114 Z"
              fill="#f87171"
            />
            <path d="M82 105 C85 104 87 106 86 106" fill="none" stroke="#b91c1c" strokeWidth="1" strokeLinecap="round" />
            <path d="M118 105 C115 104 113 106 114 106" fill="none" stroke="#b91c1c" strokeWidth="1" strokeLinecap="round" />
          </g>
        ) : expression === 'concerned' ? (
          <path d="M89 110 C96 107 104 107 111 110" fill="none" stroke="#7f1d1d" strokeWidth="2.2" strokeLinecap="round" />
        ) : (
          <path d="M88 107 C94 111 106 111 112 107" fill="none" stroke="#7f1d1d" strokeWidth="2.2" strokeLinecap="round" />
        )}

        {/* Voluminous 3D Styled Dark Brown Hair */}
        <g id="hair">
          {/* Back Volume */}
          <path
            d="M58 76 C46 54 60 26 90 24 C120 22 148 40 144 70 C146 80 148 88 142 96 C134 68 138 48 112 36 C86 24 64 42 62 76 Z"
            fill="url(#eaziHairDarkGradient)"
          />
          {/* Front Wavy Tufts */}
          <path
            d="M56 70 C52 48 72 26 100 24 C132 22 152 48 140 76 C134 56 122 40 104 36 C84 32 68 46 68 62 C68 52 82 40 96 40 C108 40 116 46 114 54 C98 48 80 54 68 68 Z"
            fill="url(#eaziHairMainGradient)"
          />
          {/* Detailed Hair Strands & Highlights */}
          <path
            d="M84 28 C96 22 118 24 130 36 C124 30 108 26 94 28 Z"
            fill="#6d4128"
          />
          <path
            d="M68 42 C78 34 94 32 108 36 C98 34 82 36 72 44 Z"
            fill="#6d4128"
          />
          {/* Front Bangs over Forehead */}
          <path
            d="M66 60 C74 48 88 44 98 44 C88 46 76 54 74 66 C78 56 90 52 104 54 C92 56 84 64 80 72 C88 64 100 62 112 66 C98 68 90 76 86 82 C88 74 98 70 108 72 C96 74 88 80 84 86 C82 78 80 70 66 60 Z"
            fill="#3e2316"
          />
          <path
            d="M102 46 C116 46 128 54 134 66 C128 58 118 54 106 52 Z"
            fill="#5a341e"
          />
        </g>
      </g>
    );
  };

  // Render pose-specific elements & accessories
  const renderPoseContent = () => {
    switch (pose) {
      case 'welcome':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Waving Hand (Viewer's left) */}
            <g className={animate ? 'animate-bounce' : ''} style={{ animationDuration: '2.4s' }}>
              {/* Arm connected to royal blue hoodie */}
              <path d="M52 110 L44 88 C40 82 46 76 52 80 L62 96 L76 128 Z" fill="#1d4ed8" />
              {/* Palm and 5 Waving Fingers */}
              <g transform="translate(18, 52)">
                {/* Palm */}
                <ellipse cx="26" cy="28" rx="11" ry="12" fill="#fba779" />
                {/* Thumb */}
                <path d="M36 28 C42 26 44 32 38 36 C34 38 32 34 32 30 Z" fill="#fba779" />
                {/* Index finger */}
                <rect x="25" y="10" width="5.5" height="15" rx="2.8" fill="#fba779" transform="rotate(12 28 17)" />
                {/* Middle finger (longest) */}
                <rect x="18" y="6" width="5.5" height="18" rx="2.8" fill="#fba779" transform="rotate(2 21 15)" />
                {/* Ring finger */}
                <rect x="11" y="9" width="5.5" height="16" rx="2.8" fill="#fba779" transform="rotate(-8 14 17)" />
                {/* Pinky finger */}
                <rect x="5" y="15" width="5" height="13" rx="2.5" fill="#fba779" transform="rotate(-18 7.5 21.5)" />
                {/* Finger creases */}
                <line x1="19" y1="18" x2="23" y2="18" stroke="#e0855a" strokeWidth="1" strokeLinecap="round" />
                <line x1="26" y1="19" x2="30" y2="20" stroke="#e0855a" strokeWidth="1" strokeLinecap="round" />
                <line x1="12" y1="20" x2="16" y2="19" stroke="#e0855a" strokeWidth="1" strokeLinecap="round" />
              </g>
            </g>

            {/* Royal Blue Hoodie Body */}
            <path
              d="M58 132 C54 158 50 185 48 200 L152 200 C150 185 146 158 142 132 C128 126 72 126 58 132 Z"
              fill="url(#eaziHoodieGradient)"
            />
            {/* White Undershirt Collar */}
            <path d="M88 128 Q100 138 112 128 L114 136 Q100 146 86 136 Z" fill="#ffffff" />
            {/* Zipper Line */}
            <line x1="100" y1="140" x2="100" y2="188" stroke="#ffffff" strokeWidth="2.5" strokeDasharray="3,1" />
            {/* Hoodie White Drawstrings with Aglets */}
            <path d="M92 138 Q90 156 91 168" stroke="#ffffff" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <rect x="89.5" y="166" width="3" height="4" rx="1" fill="#cbd5e1" />
            <path d="M108 138 Q110 156 109 168" stroke="#ffffff" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <rect x="107.5" y="166" width="3" height="4" rx="1" fill="#cbd5e1" />

            {/* Chest EaziPrints Branding Badge */}
            <g transform="translate(116, 144) scale(0.48)">
              <rect x="-2" y="-2" width="28" height="14" rx="4" fill="rgba(255,255,255,0.25)" />
              <path d="M2 1 L6 8 L10 1 Z" fill="#38bdf8" />
              <path d="M7 1 L11 8 L15 1 Z" fill="#f43f5e" />
              <path d="M12 1 L16 8 L20 1 Z" fill="#facc15" />
            </g>

            {/* Head */}
            {renderEaziHead(0.92, 8, 4, 'happy')}

            {/* Holding EaziPrints White Paper Banner at Bottom */}
            <g transform="translate(20, 142)">
              {/* Banner Shadow */}
              <rect x="2" y="4" width="160" height="54" rx="8" fill="rgba(15,23,42,0.18)" filter="blur(3px)" />
              {/* Banner Body */}
              <path
                d="M 6 0 L 154 0 C 158 0 162 4 162 8 L 162 44 C 162 48 158 52 152 52 L 140 52 C 136 46 148 40 148 40 L 6 40 C 2 40 0 36 0 32 L 0 6 C 0 2 2 0 6 0 Z"
                fill="#ffffff"
                stroke="#e2e8f0"
                strokeWidth="1.2"
              />
              {/* Bottom right curled page fold */}
              <path d="M 140 52 C 148 52 162 44 162 44 L 148 40 C 144 46 140 52 140 52 Z" fill="#e2e8f0" />

              {/* EaziPrints Logo Folded Paper Graphic */}
              <g transform="translate(16, 10) scale(1.1)">
                <path d="M0 4 L8 0 L14 16 L6 20 Z" fill="#00b4d8" />
                <path d="M7 3 L15 1 L19 18 L11 20 Z" fill="#ec4899" />
                <path d="M14 4 L21 3 L25 20 L18 21 Z" fill="#ffd000" />
              </g>

              {/* Wordmark Text */}
              <text x="52" y="27" fill="#0f172a" fontSize="17" fontWeight="900" fontFamily="system-ui, -apple-system, sans-serif" letterSpacing="-0.5px">
                EaziPrints
              </text>

              {/* Left Hand Holding Banner Top Edge (Viewer's right) */}
              <g transform="translate(132, -4)">
                <rect x="0" y="0" width="5.5" height="10" rx="2.5" fill="#fba779" />
                <rect x="6" y="0" width="5.5" height="11" rx="2.5" fill="#fba779" />
                <rect x="12" y="1" width="5.5" height="10" rx="2.5" fill="#fba779" />
                <rect x="18" y="2" width="5" height="8" rx="2.2" fill="#fba779" />
                <line x1="3" y1="5" x2="3" y2="8" stroke="#e0855a" strokeWidth="0.8" />
                <line x1="9" y1="6" x2="9" y2="9" stroke="#e0855a" strokeWidth="0.8" />
                <line x1="15" y1="6" x2="15" y2="8" stroke="#e0855a" strokeWidth="0.8" />
              </g>
            </g>
          </svg>
        );

      case 'guide':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />
            <path d="M88 134 Q100 144 112 134 L114 142 Q100 152 86 142 Z" fill="#ffffff" />
            <line x1="100" y1="146" x2="100" y2="190" stroke="#ffffff" strokeWidth="2" strokeDasharray="3,1" />

            {/* Head */}
            {renderEaziHead(1, 0, 0, 'smile')}

            {/* Card & Pointing Hand */}
            <g transform="translate(30, 150)">
              <rect x="0" y="0" width="140" height="42" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
              <text x="70" y="24" textAnchor="middle" fill="#1e3a8a" fontSize="13" fontWeight="800" fontStyle="italic">
                Let's get started!
              </text>
              {/* Pointing Hand */}
              <ellipse cx="28" cy="0" rx="9" ry="6" fill="#fba779" />
              <path d="M28 4 L28 16 L32 16 L32 4 Z" fill="#fba779" />
            </g>
          </svg>
        );

      case 'thinking':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />

            {/* Head */}
            {renderEaziHead(1, 0, 0, 'thinking')}

            {/* Hand on chin */}
            <g transform="translate(108, 115)">
              <ellipse cx="0" cy="0" rx="10" ry="7" fill="#fba779" />
              <path d="M-4 -4 C0 -8 6 -8 8 -2" stroke="#ea885a" strokeWidth="1.2" fill="none" />
              <path d="M4 6 L12 28 L-2 30 Z" fill="#1d4ed8" />
            </g>

            {/* Floating Blue Question Mark */}
            <g className={animate ? 'animate-bounce' : ''} style={{ animationDuration: '2.5s' }} transform="translate(150, 40)">
              <circle cx="10" cy="10" r="14" fill="#3b82f6" opacity="0.15" />
              <text x="10" y="16" textAnchor="middle" fill="#2563eb" fontSize="22" fontWeight="900">
                ?
              </text>
            </g>
          </svg>
        );

      case 'success':
      case 'payment':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Sparkles */}
            <circle cx="36" cy="50" r="3" fill="#facc15" />
            <circle cx="164" cy="46" r="3" fill="#facc15" />

            {/* Thumbs Up Hand */}
            <g transform="translate(36, 100)">
              <ellipse cx="12" cy="14" rx="9" ry="8" fill="#fba779" />
              <path d="M12 6 C10 0 16 -2 18 4 L18 14 Z" fill="#fba779" />
              <path d="M12 14 L28 36 L12 40 Z" fill="#1d4ed8" />
            </g>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />

            {/* Head */}
            {renderEaziHead(1, 0, 0, 'wink')}

            {/* Green Success Badge */}
            <g transform="translate(142, 90)">
              <circle cx="12" cy="12" r="14" fill="#10b981" />
              <path d="M7 12 L11 16 L18 8" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </svg>
        );

      case 'support':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />

            {/* Head */}
            {renderEaziHead(1, 0, 0, 'happy')}

            {/* Professional Call Center Headset */}
            <g id="headset">
              {/* Headband */}
              <path d="M52 92 C48 44 152 44 148 92" fill="none" stroke="#0f172a" strokeWidth="4.5" strokeLinecap="round" />
              {/* Left Earpad */}
              <rect x="46" y="82" width="10" height="20" rx="4" fill="#1e293b" />
              <rect x="52" y="85" width="4" height="14" rx="2" fill="#475569" />
              {/* Right Earpad */}
              <rect x="144" y="82" width="10" height="20" rx="4" fill="#1e293b" />
              {/* Boom Microphone */}
              <path d="M52 98 Q58 116 84 116" fill="none" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
              <ellipse cx="86" cy="116" rx="4.5" ry="3" fill="#0f172a" />
              <circle cx="86" cy="116" r="1.5" fill="#38bdf8" />
            </g>
          </svg>
        );

      case 'error':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />

            {/* Head with concerned expression */}
            {renderEaziHead(1, 0, 0, 'concerned')}

            {/* Hand scratching back of head */}
            <g transform="translate(138, 70)">
              <ellipse cx="6" cy="12" rx="9" ry="7" fill="#fba779" />
              <path d="M6 12 L-4 40 L-14 36 Z" fill="#1d4ed8" />
            </g>

            {/* Exclamation Mark */}
            <g transform="translate(150, 40)" className={animate ? 'animate-bounce' : ''}>
              <circle cx="10" cy="10" r="14" fill="#ef4444" opacity="0.18" />
              <text x="10" y="16" textAnchor="middle" fill="#dc2626" fontSize="22" fontWeight="900">
                !
              </text>
            </g>
          </svg>
        );

      case 'tip':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />

            {/* Head */}
            {renderEaziHead(1, 0, 0, 'happy')}

            {/* Pointing Finger Up at Lightbulb */}
            <g transform="translate(136, 68)">
              <ellipse cx="6" cy="20" rx="8" ry="7" fill="#fba779" />
              <path d="M6 10 L6 -2 C6 -5 10 -5 10 -2 L10 16 Z" fill="#fba779" />
              <path d="M6 24 L-2 46 L-14 42 Z" fill="#1d4ed8" />
            </g>

            {/* Glowing Lightbulb */}
            <g transform="translate(138, 22)">
              <circle cx="12" cy="12" r="12" fill="#fef08a" opacity="0.4" className={animate ? 'animate-pulse' : ''} />
              <path d="M8 8 C8 4 16 4 16 8 C16 11 14 13 14 15 L10 15 C10 13 8 11 8 8 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
              <rect x="10" y="15" width="4" height="2.5" fill="#94a3b8" />
              <line x1="12" y1="0" x2="12" y2="-4" stroke="#eab308" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="20" y1="4" x2="23" y2="2" stroke="#eab308" strokeWidth="1.5" strokeLinecap="round" />
            </g>
          </svg>
        );

      case 'order':
      case 'store':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />

            {/* Head */}
            {renderEaziHead(1, 0, 0, 'happy')}

            {/* Cardboard Package Box with EaziPrints logo */}
            <g transform="translate(65, 138)">
              {/* Box */}
              <rect x="0" y="0" width="70" height="48" rx="6" fill="#d97706" stroke="#b45309" strokeWidth="1.5" />
              {/* Tape */}
              <line x1="35" y1="0" x2="35" y2="48" stroke="#fde68a" strokeWidth="6" opacity="0.8" />
              <rect x="22" y="18" width="26" height="12" rx="3" fill="#ffffff" />
              <text x="35" y="27" textAnchor="middle" fill="#1e3a8a" fontSize="7" fontWeight="900">
                EaziPrints
              </text>
              {/* Hands holding the box */}
              <ellipse cx="-4" cy="24" rx="7" ry="6" fill="#fba779" />
              <ellipse cx="74" cy="24" rx="7" ry="6" fill="#fba779" />
            </g>
          </svg>
        );

      case 'printer':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Hoodie */}
            <path d="M60 138 C55 160 52 185 50 200 L150 200 C148 185 145 160 140 138 C128 132 72 132 60 138 Z" fill="url(#eaziHoodieGradient)" />

            {/* Head */}
            {renderEaziHead(1, 0, 0, 'happy')}

            {/* Desktop Printer on the right */}
            <g transform="translate(100, 146)">
              <rect x="0" y="8" width="80" height="34" rx="5" fill="#1e293b" stroke="#334155" strokeWidth="1.5" />
              <rect x="15" y="0" width="50" height="12" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
              <rect x="18" y="24" width="44" height="20" rx="2" fill="#ffffff" stroke="#94a3b8" strokeWidth="1" />
              <circle cx="68" cy="18" r="2.5" fill="#10b981" />
            </g>
          </svg>
        );

      case 'empty':
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-md overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Peeking Head */}
            {renderEaziHead(0.9, 10, 10, 'smile')}

            {/* Empty Signboard */}
            <g transform="translate(20, 130)">
              <rect x="0" y="0" width="160" height="60" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="2" />
              <text x="80" y="26" textAnchor="middle" fill="#0f172a" fontSize="13" fontWeight="800">
                No orders yet!
              </text>
              <text x="80" y="44" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="500">
                When customers place an order, you'll see it here.
              </text>
              {/* Hands resting on card */}
              <ellipse cx="28" cy="0" rx="10" ry="6" fill="#fba779" />
              <ellipse cx="132" cy="0" rx="10" ry="6" fill="#fba779" />
            </g>
          </svg>
        );

      case 'avatar':
      default:
        return (
          <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-sm overflow-visible">
            <defs>
              <linearGradient id="eaziSkinGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fba779" />
              </linearGradient>
              <linearGradient id="eaziHairMainGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4a2818" />
                <stop offset="100%" stopColor="#2c170c" />
              </linearGradient>
              <linearGradient id="eaziHairDarkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3b1f13" />
                <stop offset="100%" stopColor="#1a0d07" />
              </linearGradient>
              <linearGradient id="eaziHoodieGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1d4ed8" />
              </linearGradient>
            </defs>

            {/* Circular Backdrop or Aura */}
            <circle cx="100" cy="100" r="92" fill="#eff6ff" />

            {/* Shoulders / Hoodie Top */}
            <path
              d="M54 150 C50 174 46 195 44 200 L156 200 C154 195 150 174 146 150 C132 144 68 144 54 150 Z"
              fill="url(#eaziHoodieGradient)"
            />
            {/* White Undershirt Collar */}
            <path d="M86 142 Q100 152 114 142 L116 150 Q100 160 84 150 Z" fill="#ffffff" />
            {/* Zipper Line */}
            <line x1="100" y1="154" x2="100" y2="196" stroke="#ffffff" strokeWidth="2.5" strokeDasharray="3,1" />
            {/* White Drawstrings */}
            <path d="M92 152 Q90 168 91 180" stroke="#ffffff" strokeWidth="2.5" fill="none" strokeLinecap="round" />
            <path d="M108 152 Q110 168 109 180" stroke="#ffffff" strokeWidth="2.5" fill="none" strokeLinecap="round" />

            {/* Head (Scaled to be compact and elegant) */}
            {renderEaziHead(0.82, 18, 14, 'happy')}
          </svg>
        );
    }
  };

  return (
    <div
      className={`inline-flex items-center justify-center relative select-none ${className}`}
      style={{ width: pixelSize, height: pixelSize }}
      role="img"
      aria-label={alt}
    >
      {renderPoseContent()}
    </div>
  );
};
