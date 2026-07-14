import { supabase } from './server/supabase';
import { normalizeIsraeliPhone } from './phone';

/**
 * Add a booking customer to the WhatsApp broadcast list.
 *
 * - New phone -> inserted with source 'booking'.
 * - Existing phone -> left completely untouched: never flips opted_out back,
 *   never overwrites data (only fills in a missing name).
 * - Never throws: a broadcast-list hiccup must not fail a booking.
 */
export async function upsertCustomerFromBooking(name: string, phone: string): Promise<void> {
  try {
    const normalized = normalizeIsraeliPhone(phone);
    if (!normalized) return;

    const { data, error } = await supabase
      .from('customers')
      .upsert(
        [{ phone: normalized, name: name?.trim() || null, source: 'booking' }],
        { onConflict: 'phone', ignoreDuplicates: true }
      )
      .select('id');

    if (error) {
      console.error('customers upsert failed:', error);
      return;
    }

    // Duplicate was ignored -> row already existed. Fill the name only if missing.
    if ((data?.length ?? 0) === 0 && name?.trim()) {
      await supabase
        .from('customers')
        .update({ name: name.trim() })
        .eq('phone', normalized)
        .is('name', null);
    }
  } catch (e) {
    console.error('upsertCustomerFromBooking error:', e);
  }
}
