"use client";

import { useCallback, useRef, useState } from "react";
import { startsInSystemGestureZone } from "@/lib/pointerGuard";

const SETTLE_MS = 500;
const SETTLE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

function clamp(v: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, v));
}

interface SliderProps {
	value: number;
	min: number;
	max: number;
	step?: number;
	ariaLabel: string;
	onChange: (value: number) => void;
	onCommit?: (value: number) => void;
	disabled?: boolean;
	/** Color of the straight-line value marker — typically computed from the
	 *  value itself (see lib/colorUtils) so it reflects what's being set. */
	indicatorColor: string;
	className?: string;
}

export default function Slider({
	value,
	min,
	max,
	step = 1,
	ariaLabel,
	onChange,
	onCommit,
	disabled,
	indicatorColor,
	className = "",
}: SliderProps) {
	const trackRef = useRef<HTMLDivElement>(null);
	const [dragging, setDragging] = useState(false);
	// Verdien da dra-bevegelsen startet, så vi kan rulle tilbake ved avbrudd.
	const startRef = useRef(value);

	const pct = ((value - min) / (max - min)) * 100;

	// Under dra følger markøren fingeren direkte. Endres verdien utenfra
	// (scene, polling, «dimme alle»), glir den over i stedet for å hoppe.
	const valueTransition = (props: string) =>
		props
			.split(",")
			.map((p) => `${p.trim()} ${dragging ? "0ms" : `${SETTLE_MS}ms`} ${SETTLE_EASE}`)
			.join(", ");

	const valueFromPointer = useCallback(
		(clientX: number) => {
			const el = trackRef.current;
			if (!el) return value;
			const rect = el.getBoundingClientRect();
			const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
			const raw = min + ratio * (max - min);
			return clamp(Math.round(raw / step) * step, min, max);
		},
		[min, max, step, value],
	);

	const handlePointerDown = (e: React.PointerEvent) => {
		if (disabled) return;
		// Sveip opp fra bunnkanten (gå ut av appen) skal ikke endre lyset.
		if (startsInSystemGestureZone(e)) return;
		(e.target as HTMLElement).setPointerCapture(e.pointerId);
		startRef.current = value;
		setDragging(true);
		onChange(valueFromPointer(e.clientX));
	};
	const handlePointerMove = (e: React.PointerEvent) => {
		if (!dragging) return;
		onChange(valueFromPointer(e.clientX));
	};
	const handlePointerUp = (e: React.PointerEvent) => {
		if (!dragging) return;
		setDragging(false);
		onCommit?.(valueFromPointer(e.clientX));
	};

	const handlePointerCancel = () => {
		if (!dragging) return;
		setDragging(false);
		// Systemet tok over gesten (f.eks. hjem-sveip): rull tilbake, ikke send.
		onChange(startRef.current);
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (disabled) return;
		let next: number | null = null;
		if (e.key === "ArrowRight" || e.key === "ArrowUp") next = clamp(value + step, min, max);
		if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = clamp(value - step, min, max);
		if (e.key === "Home") next = min;
		if (e.key === "End") next = max;
		if (next === null) return;
		e.preventDefault();
		onChange(next);
		onCommit?.(next);
	};

	return (
		<div
			ref={trackRef}
			role="slider"
			tabIndex={disabled ? -1 : 0}
			aria-label={ariaLabel}
			aria-valuemin={min}
			aria-valuemax={max}
			aria-valuenow={value}
			aria-disabled={disabled}
			onPointerDown={handlePointerDown}
			onPointerMove={handlePointerMove}
			onPointerUp={handlePointerUp}
			onPointerCancel={handlePointerCancel}
			onKeyDown={handleKeyDown}
			className={`relative h-10 rounded-full border border-border bg-surface-2/50 touch-none overflow-hidden transition-colors ${
				disabled ? "opacity-30" : "cursor-pointer hover:bg-surface-2/80"
			} ${className}`}
		>
			<div
				className="absolute inset-y-0 left-0"
				style={{
					width: `${pct}%`,
					backgroundColor: indicatorColor,
					transition: valueTransition("width, background-color"),
				}}
			/>
			<div
				className="absolute top-1/2 w-1.5 h-6 rounded-full bg-white/90 shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
				style={{
					left: `${pct}%`,
					transform: `translate(-50%, -50%) scaleY(${dragging ? 1.2 : 1})`,
					transition: `${valueTransition("left")}, transform 150ms ease-out`,
				}}
			/>
		</div>
	);
}
