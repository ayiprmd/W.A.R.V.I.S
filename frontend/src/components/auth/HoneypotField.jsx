import * as React from 'react';

/**
 * Field honeypot anti-bot tersembunyi off-screen (bukan type="hidden" atau display:none).
 * Memakai nama "website_url" + autoComplete="off" + tabIndex={-1} + aria-hidden="true"
 * agar tidak pernah diisi otomatis oleh browser/password manager dan tidak terjangkau Tab/screen reader.
 */
export function HoneypotField({
  value = '',
  onChange,
  id = 'website_url',
  name = 'website_url',
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -left-[9999px] top-auto h-px w-px overflow-hidden opacity-0"
    >
      <label htmlFor={id} tabIndex={-1}>
        Website
      </label>
      <input
        id={id}
        type="text"
        name={name}
        value={value}
        onChange={onChange}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />
    </div>
  );
}

export default HoneypotField;
