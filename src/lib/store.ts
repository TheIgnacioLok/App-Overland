import { openDB } from 'idb'
import { legKey } from './routing'
import type { Trip } from './types'

const db = openDB('app-overland', 1, {
  upgrade(d) {
    d.createObjectStore('trips', { keyPath: 'id' })
  },
})

export const loadTrips = async (): Promise<Trip[]> => (await (await db).getAll('trips')).sort((a: Trip, b: Trip) => b.updatedAt - a.updatedAt)

export async function saveTrip(trip: Trip): Promise<void> {
  // Solo se guardan los tramos en uso; los demás sirven para deshacer durante la sesión.
  const legs: Trip['legs'] = {}
  for (let i = 1; i < trip.points.length; i++) {
    const k = legKey(trip.points[i - 1], trip.points[i])
    if (trip.legs[k]) legs[k] = trip.legs[k]
  }
  await (await db).put('trips', { ...trip, legs })
}

export const deleteTrip = async (id: string): Promise<void> => (await db).delete('trips', id)
