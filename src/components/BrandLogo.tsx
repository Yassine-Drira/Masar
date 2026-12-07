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
      <clipPath id="mgTileClip">
        <rect x="10" y="10" width="492" height="492" rx="112" />
      </clipPath>
      <linearGradient id="mgSpec" x1="90" y1="140" x2="422" y2="375" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFC640" />
        <stop offset="28%" stopColor="#34D399" />
        <stop offset="52%" stopColor="#FF6E52" />
        <stop offset="76%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#4285F4" />
      </linearGradient>
      <radialGradient id="mgWarmPeak" cx="68%" cy="28%" r="48%">
        <stop offset="0%" stopColor="#FF6E52" stopOpacity="0.92" />
        <stop offset="55%" stopColor="#FF6E52" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="mgBlueWing" cx="50%" cy="85%" r="65%">
        <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.95" />
        <stop offset="65%" stopColor="#3B82F6" stopOpacity="0" />
      </radialGradient>
      <mask id="mgWaveMask">
        <path
          d="M 98 370 C 132 326, 140 146, 186 146 C 224 146, 228 250, 256 250 C 284 250, 288 146, 326 146 C 372 146, 380 326, 414 370"
          stroke="#FFFFFF"
          strokeWidth="62"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </mask>
    </defs>

    <g clipPath="url(#mgTileClip)">
      <rect x="10" y="10" width="492" height="492" fill="#12141A" />
      <g stroke="#FFFFFF" strokeOpacity="0.065" strokeWidth="3">
        <line x1="102" y1="10" x2="102" y2="502" />
        <line x1="205" y1="10" x2="205" y2="502" />
        <line x1="307" y1="10" x2="307" y2="502" />
        <line x1="410" y1="10" x2="410" y2="502" />
        <line x1="10" y1="102" x2="502" y2="102" />
        <line x1="10" y1="205" x2="502" y2="205" />
        <line x1="10" y1="307" x2="502" y2="307" />
        <line x1="10" y1="410" x2="502" y2="410" />
      </g>
    </g>
    <rect x="10" y="10" width="492" height="492" rx="112" stroke="#FFFFFF" strokeOpacity="0.09" strokeWidth="6" />

    <g mask="url(#mgWaveMask)">
      <rect x="0" y="0" width="512" height="512" fill="url(#mgSpec)" />
      <rect x="0" y="0" width="512" height="512" fill="url(#mgWarmPeak)" />
      <rect x="0" y="0" width="512" height="512" fill="url(#mgBlueWing)" />
    </g>
  </svg>
);

