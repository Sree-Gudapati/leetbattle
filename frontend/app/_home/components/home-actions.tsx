'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useAuth } from '../../login/context';
import { hostLobby } from '../../lobby/host-lobby';
import CodeRain from './code-rain';

export const MENU = [
	{ title: 'Practice', description: 'Three random problems in the editor', href: '/editor' },
	{ title: 'Lobby', description: 'Join a lobby and pick a team', href: '/lobby' },
	{ title: 'Ladder', description: 'Queue for a 1v1, 2v2 or 3v3 match', href: '/ladder' },
	{ title: 'Settings', description: 'Name, password and color theme', href: '/settings' },
];

// The rows of the menu, in order: the pages up to Ladder, Host Lobby
// (US-9-T-1), Settings, then Log out at the bottom.
const HOST_LOBBY = MENU.findIndex((option) => option.title === 'Ladder') + 1;
const ROWS = MENU.length + 2;
const LOG_OUT = MENU.length + 1;
// A page's row: the pages after Host Lobby sit one row further down.
const rowOf = (menuIndex: number) => (menuIndex < HOST_LOBBY ? menuIndex : menuIndex + 1);
const menuIndexOf = (row: number) => (row < HOST_LOBBY ? row : row - 1);

// Signed-in home screen, styled like a game title screen: the player's name,
// a big LeetBattle title and a stacked menu, over the falling code.
// Hover, Tab or the arrow keys pick a row; Enter opens it.
export default function HomeActions() {
	const { logout } = useAuth();
	const router = useRouter();
	const [selected, setSelected] = useState(0);
	const [hostError, setHostError] = useState<string | null>(null);
	const selectedRef = useRef(0);
	const rows = useRef<(HTMLElement | null)[]>([]);

	const select = (index: number) => {
		selectedRef.current = index;
		setSelected(index);
	};

	const onHostLobby = async () => {
		let code: string;
		try {
			code = await hostLobby();
		} catch (error) {
			setHostError((error as Error).message === 'already-in-lobby'
				? 'You are already in a lobby. Leave it before hosting another.'
				: 'Could not host a lobby. Try again.');
			return;
		}
		router.push(`/lobby/${code}`);
	};

	const onLogout = async () => {
		await logout();
		router.push('/');
	};

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				const next = (selectedRef.current + (e.key === 'ArrowDown' ? 1 : -1) + ROWS) % ROWS;
				selectedRef.current = next;
				setSelected(next);
				rows.current[next]?.focus();
			}
			// A focused row opens itself; with nothing focused, Enter opens the selected row.
			const nothingFocused = !document.activeElement || document.activeElement === document.body;
			if (e.key === 'Enter' && nothingFocused) {
				if (selectedRef.current === LOG_OUT) {
					void onLogout();
				} else if (selectedRef.current === HOST_LOBBY) {
					void onHostLobby();
				} else {
					router.push(MENU[menuIndexOf(selectedRef.current)].href);
				}
			}
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	return (
		<div className="relative flex w-full flex-1 self-stretch overflow-hidden">
			<CodeRain />
			<div aria-hidden="true" className="lb-title-fade pointer-events-none absolute inset-0" />
			<div className="relative flex flex-1 flex-col justify-center px-[clamp(24px,8vw,110px)] py-16">
				<h1 className="lb-rise-in m-0 text-[clamp(56px,8vw,96px)] font-black leading-[0.9] tracking-[-0.055em]" style={{ '--d': '0.1s' } as CSSProperties}>
					Leet<span className="text-primary">Battle</span>
				</h1>
				<ul aria-label="Menu" className="mt-14 mb-0 flex list-none flex-col gap-0.5 p-0">
					{MENU.map((option, i) => (
						<Fragment key={option.title}>
							<li>
								<Link
									ref={(el) => {
										rows.current[rowOf(i)] = el;
									}}
									href={option.href}
									data-selected={rowOf(i) === selected}
									onMouseEnter={() => select(rowOf(i))}
									onFocus={() => select(rowOf(i))}
									className="lb-title-row lb-rise-in"
									style={{ '--d': `${0.25 + rowOf(i) * 0.07}s` } as CSSProperties}
								>
									<span>{option.title}</span>
									<span className="lb-title-desc">{option.description}</span>
								</Link>
							</li>
							{/* US-9-T-1: hosting sits after Ladder. It creates a lobby on the server, so it is a button, not a link. */}
							{option.title === 'Ladder' && (
								<li>
									<button
										ref={(el) => {
											rows.current[HOST_LOBBY] = el;
										}}
										type="button"
										data-selected={selected === HOST_LOBBY}
										onMouseEnter={() => select(HOST_LOBBY)}
										onFocus={() => select(HOST_LOBBY)}
										onClick={onHostLobby}
										className="lb-title-row lb-rise-in"
										style={{ '--d': `${0.25 + HOST_LOBBY * 0.07}s` } as CSSProperties}
									>
										<span>Host Lobby</span>
										<span className="lb-title-desc">Create a lobby and share its code</span>
									</button>
								</li>
							)}
						</Fragment>
					))}
					<li>
						<button
							ref={(el) => {
								rows.current[LOG_OUT] = el;
							}}
							type="button"
							data-selected={selected === LOG_OUT}
							onMouseEnter={() => select(LOG_OUT)}
							onFocus={() => select(LOG_OUT)}
							onClick={onLogout}
							className="lb-title-row lb-title-row-small lb-rise-in"
							style={{ '--d': `${0.25 + LOG_OUT * 0.07}s` } as CSSProperties}
						>
							Log out
						</button>
					</li>
				</ul>
				{hostError && <div role="alert" className="mt-6 max-w-md rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">{hostError}</div>}
			</div>
			<div className="absolute bottom-11 left-[clamp(24px,8vw,110px)] hidden items-center gap-5 text-[13px] text-muted sm:flex">
				<span className="flex items-center gap-2"><kbd className="lb-key">↑</kbd><kbd className="lb-key">↓</kbd><span>Select</span></span>
				<span className="flex items-center gap-2"><kbd className="lb-key">Enter</kbd><span>Open</span></span>
			</div>
		</div>
	);
}
