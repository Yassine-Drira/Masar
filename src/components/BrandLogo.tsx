import React from 'react';

interface BrandLogoProps {
  size?: number;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 30 }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    width={size}
    height={size}
    fill="none"
    style={{ display: 'block', flexShrink: 0 }}
  >
    <defs>
      <radialGradient id="mgBg" cx="32%" cy="24%" r="85%">
        <stop offset="0%" stopColor="#17233b" />
        <stop offset="55%" stopColor="#0c1220" />
        <stop offset="100%" stopColor="#060911" />
      </radialGradient>
      <linearGradient id="mgRim" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.65" />
        <stop offset="50%" stopColor="#8b5cf6" stopOpacity="0.35" />
        <stop offset="100%" stopColor="#34d399" stopOpacity="0.55" />
      </linearGradient>
      <linearGradient id="mgTop" x1="120" y1="256" x2="380" y2="132" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#22d3ee" />
        <stop offset="100%" stopColor="#a78bfa" />
      </linearGradient>
      <linearGradient id="mgMid" x1="120" y1="256" x2="394" y2="256" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#22d3ee" />
        <stop offset="100%" stopColor="#34d399" />
      </linearGradient>
      <linearGradient id="mgBot" x1="120" y1="256" x2="380" y2="380" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#22d3ee" />
        <stop offset="55%" stopColor="#fb7185" />
        <stop offset="100%" stopColor="#fbbf24" />
      </linearGradient>
    </defs>

    <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#mgBg)" />
    <rect x="20" y="20" width="472" height="472" rx="112" stroke="url(#mgRim)" strokeWidth="8" />

    <path
      d="M 374 136 C 424 196, 424 316, 374 376"
      stroke="#e2e8f0"
      strokeOpacity="0.32"
      strokeWidth="6"
      strokeDasharray="10 10"
      strokeLinecap="round"
    />

    <path d="M 136 256 C 228 256, 232 136, 362 136" stroke="url(#mgTop)" strokeWidth="20" strokeLinecap="round" />
    <path d="M 136 256 L 376 256" stroke="url(#mgMid)" strokeWidth="20" strokeLinecap="round" />
    <path d="M 136 256 C 228 256, 232 376, 362 376" stroke="url(#mgBot)" strokeWidth="20" strokeLinecap="round" />

    <circle cx="132" cy="256" r="46" fill="#082f49" stroke="#22d3ee" strokeWidth="12" />
    <circle cx="132" cy="256" r="20" fill="#cffafe" />

    <circle cx="368" cy="136" r="36" fill="#2e1065" stroke="#a78bfa" strokeWidth="10" />
    <circle cx="368" cy="136" r="14" fill="#ede9fe" />

    <circle cx="384" cy="256" r="34" fill="#022c22" stroke="#34d399" strokeWidth="10" />
    <circle cx="384" cy="256" r="13" fill="#d1fae5" />

    <circle cx="368" cy="376" r="36" fill="#451a03" stroke="#fbbf24" strokeWidth="10" />
    <circle cx="368" cy="376" r="14" fill="#fef3c7" />
  </svg>
);

