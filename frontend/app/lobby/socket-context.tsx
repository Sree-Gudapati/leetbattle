'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { getToken } from '../login/controller';
import { useAuth } from '../login/context';
import { LOBBY_SERVICE_URL as SOCKET_URL } from './host-lobby';

export type TeamId = 'a' | 'b';

export interface LobbyPlayer {
	userId: string;
	displayName: string;
	team: TeamId | null;
	connected: boolean;
	ready: boolean;
}

export interface LobbyState {
	players: LobbyPlayer[];
	playerCount: number;
	readyCount: number;
	canReady: boolean;
	readyToStart: boolean;
	countdownSecondsRemaining: number | null;
	teamSize: number;
	hostId: string | null;
}

export interface LobbyError {
	code: string;
	message: string;
}

export interface LobbyReadiness {
	lobbyId: string; // the lobby's code (US-9-T-1)
	players: LobbyPlayer[];
}

// Sent once GameService has created the match; the page moves to /game/<gameId>.
export interface GameStarted {
	gameId: string;
}

interface LobbySocketContextValue {
	socket: Socket | null;
	connected: boolean;
	lobby: LobbyState | null;
	error: LobbyError | null;
	matchReadiness: LobbyReadiness | null;
	gameStarted: GameStarted | null;
	connect: (_code?: string) => Socket | null;
	clearError: () => void;
}

// What the player is told when LobbyService refuses to let them into a lobby.
const LOBBY_REFUSALS: Record<string, string> = {
	'unknown-lobby': 'This lobby no longer exists.',
	'match-started': 'This lobby\'s match has already started.',
	'lobby-full': 'This lobby is full.',
};

const LobbySocketContext = createContext<LobbySocketContextValue | null>(null);

export function LobbySocketProvider({ children }: { children: ReactNode }) {
	const { user } = useAuth();
	const [socket, setSocket] = useState<Socket | null>(null);
	const [connected, setConnected] = useState(false);
	const [lobby, setLobby] = useState<LobbyState | null>(null);
	const [error, setError] = useState<LobbyError | null>(null);
	const [matchReadiness, setMatchReadiness] = useState<LobbyReadiness | null>(null);
	const [gameStarted, setGameStarted] = useState<GameStarted | null>(null);
	const socketRef = useRef<{ userId: string; code?: string; socket: Socket } | null>(null);

	// US-9-T-1: each lobby has its own socket URL, /lobby/<code>.
	const connect = useCallback((code?: string) => {
		if (!user) return null;
		if (socketRef.current?.userId === user.id && socketRef.current.code === code) return socketRef.current.socket;

		socketRef.current?.socket.disconnect();
		const token = getToken();
		if (!token) {
			setError({ code: 'missing-token', message: 'Log in again to join the lobby.' });
			return null;
		}

		const nextSocket = io(code ? `${SOCKET_URL}/lobby/${code}` : SOCKET_URL, {
			autoConnect: false,
			auth: {
				token,
				displayName: user.name?.trim() || user.email.split('@')[0],
			},
		});
		nextSocket.on('lobby:state', (nextLobby: LobbyState) => {
			setLobby(nextLobby);
			setMatchReadiness(null);
			setError(null);
		});
		nextSocket.on('lobby:error', (nextError: LobbyError) => setError(nextError));
		nextSocket.on('lobby:ready-for-match', (readiness: LobbyReadiness) => setMatchReadiness(readiness));
		nextSocket.on('lobby:game-started', (started: GameStarted) => setGameStarted(started));
		nextSocket.on('connect_error', (connectError: Error) => {
			// US-9-T-1: LobbyService refuses a lobby it cannot let the player
			// into while connecting; the refusal's code is the error message.
			const refusal = LOBBY_REFUSALS[connectError.message];
			if (refusal) {
				setError({ code: connectError.message, message: refusal });
				return;
			}
			setError({ code: 'connection-error', message: connectError.message === 'unauthorized'
				? 'Your login session is invalid or expired. Log in again.'
				: 'Could not connect to the lobby service.' });
		});
		nextSocket.on('connect', () => setError(null));
		nextSocket.on('connect', () => setConnected(true));
		nextSocket.on('disconnect', (reason: string) => {
			setConnected(false);
			// LobbyService closes the lobby socket once the game starts. Forget it, so
			// coming back to the lobby after the match opens a fresh connection
			// instead of reusing the closed one.
			if (reason === 'io server disconnect' && socketRef.current?.socket === nextSocket) socketRef.current = null;
		});
		socketRef.current = { userId: user.id, code, socket: nextSocket };
		setSocket(nextSocket);
		setConnected(false);
		setGameStarted(null);
		nextSocket.connect();
		return nextSocket;
	}, [user]);

	useEffect(() => {
		if (user) return;
		socketRef.current?.socket.disconnect();
		socketRef.current = null;
		setSocket(null);
		setConnected(false);
		setLobby(null);
		setError(null);
		setMatchReadiness(null);
		setGameStarted(null);
	}, [user]);

	const clearError = useCallback(() => setError(null), []);
	return (
		<LobbySocketContext.Provider value={{ socket, connected, lobby, error, matchReadiness, gameStarted, connect, clearError }}>
			{children}
		</LobbySocketContext.Provider>
	);
}

export function useLobbySocket(): LobbySocketContextValue {
	const context = useContext(LobbySocketContext);
	if (!context) throw new Error('useLobbySocket must be used within LobbySocketProvider');
	return context;
}

export function useOptionalLobbySocket(): LobbySocketContextValue | null {
	return useContext(LobbySocketContext);
}
