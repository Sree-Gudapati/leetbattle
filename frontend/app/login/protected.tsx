'use client';
import { useRouter } from 'next/navigation';
import { ReactNode, useEffect } from 'react';
import { useAuth } from './context';

export default function RequireAuth({ children }: { children: ReactNode }) {
	const { user, isLoading } = useAuth();
	const router = useRouter();

	useEffect(() => {
		if (!isLoading && !user) {
			// Come back here after signing in (an invite link, for one).
			const here = window.location.pathname + window.location.search;
			router.replace(here === '/' ? '/login' : `/login?next=${encodeURIComponent(here)}`);
		}
	}, [isLoading, user, router]);

	if (isLoading || !user) {
		return null;
	}

	return <>{children}</>;
}
