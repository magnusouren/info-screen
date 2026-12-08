"use client";

import { useCallback, useRef, useState } from "react";
import { startsInSystemGestureZone } from "@/lib/pointerGuard";

function clamp(v: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, v));
}

interface LightPadProps {
	brightness: number;
	colorTemp: number;
	minTemp: number;
	maxTemp: number;
	tempStep?: number;
	onChange: (brightness: number, colorTemp: number) => void;
	onCommit?: (brightness: number, colorTemp: number) => void;
	disabled?: boolean;
	ariaLabel: string;
	/** Dot ring color — typically computed from colorTemp (see lib/colorUtils). */
	ringColor: string;
	/** Dot fill color — typically computed from brightness (see lib/colorUtils). */
	fillColor: string;
	/** Left-to-right CSS gradient hinting at the x-axis (see lib/colorUtils' kelvinGradient).
	 *  A top-to-bottom darkening overlay is always added on top to hint at the y-axis. */
	backgroundGradient?: string;
	className?: string;
}

export default function LightPad({
	brightness,
	colorTemp,
	minTemp,
	maxTemp,
	tempStep = 100,
	onChange,
	onCommit,
	disabled,
	ariaLabel,
	ringColor,
	fillColor,
	backgroundGradient,
	className = "",
}: LightPadProps) {
	const trackRef = useRef<HTMLDivElement>(null);
	const [dragging, setDragging] = useState(false);
	// Verdien da dra-bevegelsen startet, så vi kan rulle tilbake ved avbrudd.
	const startRef = useRef({ brightness, colorTemp });

	const xPct = ((colorTemp - minTemp) / (maxTemp - minTemp)) * 100;
	const yPct = 100 - ((brightness - 1) / 99) * 100;

	const valuesFromPointer = useCallback(
		(clientX: number, clientY: number) => {
			const el = trackRef.current;
			if (!el) return { brightness, colorTemp };
			const rect = el.getBoundingClientRect();
			const xRatio = clamp((clientX - rect.left) / rect.width, 0, 1);
			const yRatio = clamp((clientY - rect.top) / rect.height, 0, 1);
			const nextTemp =
				Math.round((minTemp + xRatio * (maxTemp - minTemp)) / tempStep) * tempStep;
			const nextBrightness = Math.round(1 + (1 - yRatio) * 99);
			return {
				brightness: clamp(nextBrightness, 1, 100),
				colorTemp: clamp(nextTemp, minTemp, maxTemp),
			};
		},
		[brightness, colorTemp, minTemp, maxTemp, tempStep],
	);

	const handlePointerDown = (e: React.PointerEvent) => {
		if (disabled) return;
		// Sveip opp fra bunnkanten (gå ut av appen) skal ikke endre lyset.
		if (startsInSystemGestureZone(e)) return;
		(e.target as HTMLElement).setPointerCapture(e.pointerId);
		startRef.current = { brightness, colorTemp };
		setDragging(true);
		const v = valuesFromPointer(e.clientX, e.clientY);
		onChange(v.brightness, v.colorTemp);
	};
	const handlePointerMove = (e: React.PointerEvent) => {
		if (!dragging) return;
		const v = valuesFromPointer(e.clientX, e.clientY);
		onChange(v.brightness, v.colorTemp);
	};
	const handlePointerUp = (e: React.PointerEvent) => {
		if (!dragging) return;
		setDragging(false);
		const v = valuesFromPointer(e.clientX, e.clientY);
		onCommit?.(v.brightness, v.colorTemp);
	};

	const handlePointerCancel = () => {
		if (!dragging) return;
		setDragging(false);
		// Systemet tok over gesten (f.eks. hjem-sveip): rull tilbake, ikke send.
		onChange(startRef.current.brightness, startRef.current.colorTemp);
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (disabled) return;
		let nextBrightness = brightness;
		let nextTemp = colorTemp;
		if (e.key === "ArrowUp") nextBrightness = clamp(brightness + 1, 1, 100);
		else if (e.key === "ArrowDown") nextBrightness = clamp(brightness - 1, 1, 100);
		else if (e.key === "ArrowRight") nextTemp = clamp(colorTemp + tempStep, minTemp, maxTemp);
		else if (e.key === "ArrowLeft") nextTemp = clamp(colorTemp - tempStep, minTemp, maxTemp);
		else return;
		e.preventDefault();
		onChange(nextBrightness, nextTemp);
		onCommit?.(nextBrightness, nextTemp);
	};

	return (
		<div
			ref={trackRef}
			role="slider"
			tabIndex={disabled ? -1 : 0}
			aria-label={ariaLabel}
			aria-valuemin={1}
			aria-valuemax={100}
			aria-valuenow={brightness}
			aria-valuetext={`Lysstyrke ${brightness}%, fargetemperatur ${colorTemp}K`}
			aria-disabled={disabled}
			onPointerDown={handlePointerDown}
			onPointerMove={handlePointerMove}
			onPointerUp={handlePointerUp}
			onPointerCancel={handlePointerCancel}
			onKeyDown={handleKeyDown}
			className={`relative rounded-xl border border-border bg-surface/40 touch-none transition-colors ${
				disabled ? "opacity-30" : "cursor-pointer"
			} ${className}`}
			style={
				backgroundGradient
					? {
							backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.92) 100%), ${backgroundGradient}`,
						}
					: undefined
			}
		>
			<div
				className="absolute w-5 h-5 rounded-full border-4"
				style={{
					left: `${xPct}%`,
					top: `${yPct}%`,
					transform: "translate(-50%, -50%)",
					// Glir til nye verdier fra scener/polling; følger fingeren direkte under dra.
					transition: dragging
						? "border-color 150ms, background-color 150ms"
						: "left 500ms cubic-bezier(0.32, 0.72, 0, 1), top 500ms cubic-bezier(0.32, 0.72, 0, 1), border-color 500ms, background-color 500ms",
					borderColor: ringColor,
					backgroundColor: fillColor,
				}}
			/>
		</div>
	);
}
