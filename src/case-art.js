// Use only the recorded category. Colour distinguishes subjects, not severity.
const scenes = new Map([
  ["Database access", "access"],
  ["Unauthorised access", "access"],
  ["Ransomware", "lock"],
  ["Data encryption", "lock"],
  ["Public exposure", "public"],
  ["Unauthorised disclosure", "disclosure"],
  ["Data theft", "theft"],
  ["Misdirected email", "mail"],
  ["Email disclosure", "mail"],
  ["Data loss", "loss"],
]);

const paper = `<path fill="#e3f2ff" d="M-58-76H24L58-42V76H-58Z"/>
  <path fill="#80affe" d="M24-76v34h34Z"/>
  <path stroke="#4371c3" stroke-width="8" d="M-38-41H1M-38-15H35M-38 7H35M-38 29H9"/>`;
const disk = `<path fill="#2762c7" stroke="#91baff" d="M-78 0v39a78 26 0 0 0 156 0V0"/>
  <ellipse rx="78" ry="26" fill="#abcfff" stroke="#e6f7ff"/>
  <circle cx="-54" cy="34" r="5" fill="#83ffed"/>`;
const designs = {
  access: `<g transform="rotate(-12 125 130)">
    <rect x="42" y="51" width="146" height="175" rx="17" fill="#366bde"/>
    <rect x="50" y="44" width="146" height="175" rx="17" fill="#dfedff"/>
    <rect x="95" y="56" width="55" height="12" rx="6" fill="#234375"/>
    <rect x="112" y="12" width="22" height="51" rx="9" fill="#6ca9ff"/>
    <circle cx="123" cy="107" r="23" fill="#3466c9"/>
    <path fill="#3466c9" d="M81 164a42 31 0 0 1 84 0Z"/>
    <path stroke="#81aeed" stroke-width="9" d="M82 188h82"/></g>
    <g transform="translate(199 133) rotate(37)" stroke="#10284f" stroke-width="5" fill="#75f6de">
    <path fill-rule="evenodd" d="M-13 31a35 35 0 1 1 26 0v28h17v16H13v8h15v15h-41ZM-12-3a12 12 0 1 0 24 0a12 12 0 1 0-24 0"/></g>`,
  lock: `<g transform="translate(99 53) rotate(-8)">
    ${[100, 50, 0]
      .map(
        (
          y,
        ) => `<g transform="translate(0 ${y})"><rect x="-80" width="166" height="45" rx="9" fill="#3771db" stroke="#91c3ff"/>
    <path stroke="#d4edff" stroke-width="7" d="M-58 22h55"/><circle cx="59" cy="22" r="6" fill="#80ffe0"/></g>`,
      )
      .join("")}</g>
    <path stroke="#10284f" stroke-width="29" d="M148 145v-28a32 32 0 0 1 64 0v28"/>
    <path stroke="#ffe9ae" stroke-width="16" d="M148 145v-28a32 32 0 0 1 64 0v28"/>
    <rect x="121" y="136" width="118" height="88" rx="16" fill="#ffbf5a" stroke="#10284f" stroke-width="5"/>
    <path fill="#193465" d="M174 183a13 13 0 1 1 12 0l4 19h-20Z"/>`,
  public: `<g transform="rotate(-7 130 120)">
    <rect x="23" y="40" width="201" height="145" rx="15" fill="#d8efff"/>
    <rect x="31" y="75" width="185" height="103" rx="7" fill="#3066cf"/>
    <path stroke="#305ca6" stroke-dasharray="1 15" stroke-width="8" d="M42 58h39"/>
    <path stroke="#a1c9ff" stroke-width="7" d="M47 95h52M47 117h30M47 139h18"/></g>
    <g stroke="#acfff1" stroke-width="5" transform="translate(157 151) rotate(18)">
    <circle r="77" fill="#0c4b65"/><ellipse rx="36" ry="77"/>
    <path d="M-77 0H77M-65-40Q0-23 65-40M-65 40Q0 23 65 40"/></g>`,
  mail: `<g transform="rotate(8 130 130)">
    <path fill="#133b81" stroke="#649dfc" d="M31 108l99-86 99 86v107H31Z"/>
    <g transform="translate(130 127) scale(1.12)">${paper}</g>
    <path fill="#70aaff" d="M31 108l99 66 99-66v107H31Z"/>
    <path fill="#356bdb" stroke="#a0c6ff" d="M31 215l99-69 99 69Z"/>
    <path stroke="#77ffe8" stroke-width="9" d="M6 142h53M10 167h29"/></g>`,
  theft: `<g transform="translate(105 83)" stroke-width="3">
    <g transform="translate(0 88)">${disk}</g><g transform="translate(0 44)">${disk}</g>${disk}</g>
    <path d="M111 142l96-96m-61 0h61v61" stroke="#112e59" stroke-width="36"/>
    <path d="M111 142l96-96m-61 0h61v61" stroke="#80ffe0" stroke-width="21"/>`,
  disclosure: `<path fill="#4677da" stroke="#a1c8ff" d="M26 65h67l23 24h80v126H26Z"/>
    <g transform="translate(157 119) rotate(18)">${paper}</g>
    <path d="M26 215l28-97h180l-28 97Z" fill="#2b60bd" stroke="#9ecfff" stroke-width="3"/>
    <path stroke="#91ffee" stroke-width="12" d="M85 166h86m-22-22 22 22-22 22"/>`,
  loss: `<g transform="rotate(-11 110 113)">
    <path fill="#e1efff" d="M53 32h101l36 37v38l-33 21-22-23-32 27-16-19-34 20Z"/>
    <path fill="#7ba7ee" d="M154 32v37h36Z"/>
    <path stroke="#4470b5" stroke-width="9" d="M79 61h50M79 88h81"/></g>
    <path stroke="#98d6ff" stroke-width="5" stroke-dasharray="9 10" d="M68 177l32-26 25 17 26-30 25 14 30-22 12 69-138 27Z"/>`,
  review: `<g transform="translate(105 120) rotate(-12) scale(1.16)">${paper}</g>
    <path stroke="#85b5ff" stroke-width="27" d="M182 176l42 43"/>
    <circle cx="148" cy="143" r="56" fill="#19458c" fill-opacity=".83" stroke="#9efff4" stroke-width="12"/>
    <path stroke="#d5eeff" stroke-width="8" d="M117 138q3-21 27-26"/>`,
};

export function caseArt(category) {
  const scene = scenes.get(category) ?? "review";
  return `<svg class="case-art" data-scene="${scene}" aria-hidden="true" viewBox="0 0 260 260" width="260" height="260" fill="none" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="130" cy="130" r="112" fill="#4076ee" opacity=".14"/>
    <circle cx="130" cy="130" r="111" stroke="#83b2fa" opacity=".6" stroke-dasharray="2 8"/>
    ${designs[scene]}
  </svg>`;
}
