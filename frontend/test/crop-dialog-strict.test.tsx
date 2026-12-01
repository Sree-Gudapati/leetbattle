// Bug #208: uploading a profile picture does nothing in the dev app.
// Pseudocode: test/crop-dialog-strict-test-pseudo.md.
//
// `next dev` runs React in StrictMode, which mounts every component, runs its
// effect cleanups, and mounts it again. The crop dialog used to make the
// picture's blob: link once and revoke it in a cleanup, so StrictMode revoked
// the link while the <img> still showed it, the picture never loaded, and
// "Use picture" saved nothing. These tests render the dialog in StrictMode.
//
// No test reaches a backend service: the dialog is rendered on its own, and
// onUse / onCancel are plain spies.
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import CropDialog from '../app/profile/components/crop-dialog';

// jsdom has no object URLs: each call hands out a new link (blob:1, blob:2, ...),
// so a test can tell which link was revoked.
let made: string[] = [];
let revoked: string[] = [];

beforeEach(() => {
	made = [];
	revoked = [];
	URL.createObjectURL = vi.fn(() => {
		const url = `blob:${made.length + 1}`;
		made.push(url);
		return url;
	});
	URL.revokeObjectURL = vi.fn((url: string) => {
		revoked.push(url);
	});
});
afterEach(() => {
	cleanup();
});

// Opens the crop dialog for a small PNG, the way `next dev` would render it.
function openInStrictMode() {
	const file = new File(['png'], 'me.png', { type: 'image/png' });
	return render(
		<StrictMode>
			<CropDialog file={file} onCancel={vi.fn()} onUse={vi.fn(async () => true)} />
		</StrictMode>,
	);
}

// The link the dialog's <img> is showing right now.
function shownLink(container: HTMLElement) {
	return container.querySelector('img')?.getAttribute('src') ?? null;
}

describe('Bug #208 the crop dialog under StrictMode', () => {
	// The bug itself: StrictMode's extra cleanup revoked the link the <img> still
	// used, so the browser could never load the picture.
	it('#208 keeps the shown picture\'s link alive while the dialog is open', () => {
		const { container } = openInStrictMode();
		expect(revoked).not.toContain(shownLink(container));
	});

	// The fix must not leak: closing the dialog still frees the picture it showed.
	it('#208 revokes the shown picture\'s link when the dialog closes', () => {
		const { container, unmount } = openInStrictMode();
		const shown = shownLink(container);
		unmount();
		expect(revoked).toContain(shown);
	});

	// StrictMode can make the link more than once; none of them may be left behind.
	it('#208 revokes every link it made once the dialog closes', () => {
		const { unmount } = openInStrictMode();
		unmount();
		expect(made.filter((url) => !revoked.includes(url))).toEqual([]);
	});
});
