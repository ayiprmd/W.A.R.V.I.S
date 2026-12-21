import * as React from 'react';

/**
 * Ilustrasi vector pin kertas (pushpin) warna Signal Orange bergaya garis tinta Notara (#202022)
 * menancap pada bagian atas kertas catatan.
 */
export function OrangePushpinSvg({ className = '' }) {
  return (
    <svg
      viewBox="0 0 64 76"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Lubang kecil & bayangan jatuh di permukaan kertas */}
      <ellipse cx="42.5" cy="67.5" rx="6.5" ry="2.6" fill="#202022" fillOpacity="0.16" />
      <circle cx="42" cy="67" r="2.1" fill="#202022" fillOpacity="0.45" />

      {/* Jarum logam miring menancap ke kertas */}
      <path
        d="M32.5 47.5L41.8 66.8L38.2 46.2Z"
        fill="#D5D2CA"
        stroke="#202022"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Badan pushpin oranye (bentuk jam pasir seperti pin kertas klasik) */}
      <path
        d="M15.5 23.5C11.2 22.8 9.2 18.8 10.6 15.1C12.3 10.6 20.4 7.8 29.2 9.1C36.6 10.2 41.3 13.7 40.7 17.8C40.3 20.5 37.8 22.2 34.4 23.1L36.8 35.8C42.2 36.8 46.2 40.3 46.5 44.5C46.8 48.9 40.4 52.3 32.1 52.5C23.5 52.7 16.8 49.4 16.7 44.8C16.6 40.6 20.2 37.1 25.1 35.9L22.7 23.9C20.2 24.1 17.6 23.9 15.5 23.5Z"
        fill="#F55814"
        stroke="#202022"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Garis lekuk bagian kepala pin */}
      <path
        d="M17.2 18.6C22.4 21.1 30.8 20.2 35.6 16.2"
        stroke="#202022"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Kilau kecil lembut pada sisi atas pin */}
      <path
        d="M15.8 14.3C17.6 12.7 20.8 11.7 24.4 11.6"
        stroke="#FFE2D2"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="38.5" cy="43.5" r="1.4" fill="#202022" fillOpacity="0.28" />
    </svg>
  );
}

export default OrangePushpinSvg;
