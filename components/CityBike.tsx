"use client";

import {
	BicycleIcon as Bicycle,
	LightningIcon as Lightning,
} from "@phosphor-icons/react";
import { getCoordsFast } from "@/lib/geolocation";
import { fetchJson, useCachedFetch } from "@/lib/useCachedFetch";
import type { CityBikeStation } from "@/lib/types/citybike";
import Skeleton from "./Skeleton";

function iconsForType(id: string) {
	return id === "ebike" ? [Lightning, Bicycle] : [Bicycle];
}

export default function CityBike() {
	const { data, error } = useCachedFetch<CityBikeStation[]>(
		"citybike",
		async () => {
			const coords = await getCoordsFast();
			const params = coords ? `?lat=${coords.lat}&lon=${coords.lon}` : "";
			return fetchJson<CityBikeStation[]>(`/api/citybike${params}`);
		},
		{ interval: 30 * 1000, maxStale: 15 * 60 * 1000, locationDependent: true },
	);
	const station = data?.[0] ?? null;

	if (!station) {
		return (
			<div>
				<div className="flex items-center gap-2 text-xs text-text-3 uppercase tracking-widest mb-2">
					<Bicycle size={13} weight="light" />
					Bysykkel
				</div>
				{error ? (
					<div className="text-text-5 text-sm">Bysykkeldata utilgjengelig</div>
				) : (
					<div className="flex items-center gap-4">
						{[0, 1].map((i) => (
							<div key={i} className="flex items-center gap-1.5">
								<Skeleton className="w-3.5 h-3.5 rounded-full" />
								<Skeleton className="h-3 w-5" />
							</div>
						))}
					</div>
				)}
			</div>
		);
	}

	return (
		<div>
			<div className="flex items-center gap-2 text-xs text-text-3 uppercase tracking-widest mb-2">
				<Bicycle size={13} weight="light" />
				{station.name}
			</div>
			<div className="flex items-center gap-4 text-sm">
				{station.vehicleTypes.map((v) => (
					<div
						key={v.id}
						className="flex items-center gap-1 text-text-2"
						title={v.name}
					>
						{iconsForType(v.id).map((Icon, i) => (
							<Icon key={i} size={14} weight="light" />
						))}
						<span className="font-light tabular-nums">{v.count}</span>
					</div>
				))}
			</div>
		</div>
	);
}
