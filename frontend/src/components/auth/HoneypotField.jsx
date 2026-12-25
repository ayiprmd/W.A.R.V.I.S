import * as React from 'react';

/**
 * Field honeypot anti-bot tersembunyi off-screen khusus form pendaftaran.
 * Dimulai dalam kondisi readOnly (baru aktif jika difokus secara eksplisit) dengan
 * autoComplete="one-time-code" + atribut ignore password manager agar Chrome/Safari/
 * iCloud Keychain/1Password tidak pernah mengisinya lewat autofill pengguna nyata.
 */
export function HoneypotField({
  value = '',
  onChange,
  id = 'website_url',
  name = 'website_url',
}) {
  const [isWritable, setIsWritable] = React.useState(false);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -left-[9999px] top-auto h-px w-px overflow-hidden opacity-0"
    >
      <input
        id={id}
        type="text"
        name={name}
        value={value}
        onChange={onChange}
        onFocus={() => setIsWritable(true)}
        readOnly={!isWritable}
        tabIndex={-1}
        autoComplete="one-time-code"
        spellCheck={false}
        data-lpignore="true"
        data-1p-ignore="true"
        data-bwignore="true"
        data-form-type="other"
        aria-hidden="true"
      />
    </div>
  );
}

export default HoneypotField;
