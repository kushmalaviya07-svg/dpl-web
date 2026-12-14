DPL VAULT TRANSITION FIX V2
===========================

Important: this V2 fixes the timing bug in the previous patch. Previously the
homepage reveal animation started behind the full-screen intro and had already
finished by the time the intro disappeared. In V2 the overlay finishes first;
only after it unmounts does the homepage reveal animation start.

1. Replace src/components/VaultOpening.tsx with VaultOpening.tsx from this ZIP.
2. Open src/components/vault-opening.css.
3. Remove the previous custom transition override block if you pasted V1.
4. Append the complete contents of vault-transition-override-v2.css.
5. Save all files, then run:
   npm run build
   npm run dev

Testing:
- Open a NEW INCOGNITO window or clear sessionStorage key
  dpl-cricket-vault-intro-seen in DevTools > Application > Session Storage.
- Click/touch once anywhere on the intro.
- Wait about 1.35 seconds for the door flythrough, then the homepage reveal
  plays for 1.25 seconds.

Only the intro component and its CSS are changed; match/admin/database logic
is not touched.
