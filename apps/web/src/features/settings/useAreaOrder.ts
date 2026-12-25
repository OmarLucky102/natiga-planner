import type { Area } from '@life/contract';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { errorText } from '@/ui/errorText';
import { useToast } from '@/ui/Toasts';

/** `const [shown, reorder] = useAreaOrder(areas)`. The new order shows at once; a refused one goes back. */
export function useAreaOrder(areas: Area[]): [Area[], (order: Area[]) => void] {
  const client = useQueryClient();
  const toast = useToast();
  const saving = useMutation({
    // Quick presses are saved one after another, each on top of what the one before left.
    scope: { id: 'area order' },
    mutationFn: async (order: Area[]) => {
      const saved = client.getQueryData<Area[]>(['listAreas', null]) ?? areas;
      const places = new Map(saved.map(({ id, sortOrder }) => [id, sortOrder]));
      for (const [sortOrder, { id }] of order.entries()) {
        if (places.get(id) !== sortOrder) await api('updateArea', { params: { id }, body: { sortOrder } });
      }
    },
    onError: (failure) => toast({ text: errorText(failure) }),
    onSettled: () => client.invalidateQueries({ queryKey: ['listAreas'] }),
  });
  return [saving.isPending ? saving.variables : areas, saving.mutate];
}
