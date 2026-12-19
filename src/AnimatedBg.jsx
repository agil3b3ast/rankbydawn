import React from 'react';

/** Dusk sky with a faint 8-fold lattice: pure CSS, nothing animates behind the content. */
export default function AnimatedBg() {
  return (
    <div className="bg-sky" aria-hidden="true">
      <div className="bg-lattice" />
    </div>
  );
}
