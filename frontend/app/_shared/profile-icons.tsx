// US-7-T-5: the preset profile icons, cut to 3 in PR #209: a sword, </> and !?.
// The keys match AuthService's ICONS (service/AuthService/src/utils/profile.ts);
// an unknown key, such as one of the 5 dropped icons, draws the sword.
export const PROFILE_ICONS = {
	katana: { label: 'Sword', path: 'M19 5L8 16 M15 5h4v4 M7 13l4 4 M3 21l3.5-3.5' },
	brackets: { label: 'Code', path: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M13.5 5l-3 14' },
	interrobang: { label: 'Interrobang', path: 'M8 4v10.5 M8 19.5v.01 M12.5 8a3.5 3.5 0 1 1 5.2 3.1c-1.2.7-1.9 1.5-1.9 2.9v.5 M15.8 19.5v.01' },
} as const;

export type ProfileIconKey = keyof typeof PROFILE_ICONS;

export const PROFILE_ICON_KEYS = Object.keys(PROFILE_ICONS) as ProfileIconKey[];

function isIconKey(key: string | undefined): key is ProfileIconKey {
	return !!key && key in PROFILE_ICONS;
}

// One icon as a line drawing in the current text colour.
export function ProfileIcon({ icon, className }: { icon?: string; className?: string }) {
	const key = isIconKey(icon) ? icon : 'katana';
	return (
		<svg
			data-icon={key}
			className={className}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.6"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d={PROFILE_ICONS[key].path} />
		</svg>
	);
}
