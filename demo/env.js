/* One layout rule shared by CSS (same media queries, see style.css/ritual.css), hero.js, ritual.js and main.js.
   land   : landscape phone / any very short landscape viewport   (max-height:500px) and (orientation:landscape)
   phone  : portrait-ish narrow viewport                          (max-width:760px), not land
   tablet : 761..1100 wide, not land                              -> side-copy layout with the pipe offset right
   desk   : everything else (unchanged desktop look) */
const q = (s) => matchMedia(s).matches;
export const isLand = () => q('(max-height: 500px) and (orientation: landscape)');
export const isPhone = () => !isLand() && q('(max-width: 760px)');
export const isTablet = () => !isLand() && q('(min-width: 761px) and (max-width: 1100px)');
export const mode = () => (isLand() ? 'land' : isPhone() ? 'phone' : isTablet() ? 'tablet' : 'desk');
export const isSmall = () => isLand() || isPhone();            // phone-class GPU/memory budget
export const lowTex = () => isSmall() || innerWidth <= 820;   // serve the ~50% texture set
