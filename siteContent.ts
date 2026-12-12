import type { AboutContent, TeamMember } from './types.ts';
import { getSupabaseClient } from './supabase.ts';

export type SiteContent = Partial<AboutContent> & { team?: TeamMember[] };

export const getSiteContent = async (): Promise<SiteContent | null> => {
  const { data, error } = await getSupabaseClient()
    .from('site_content')
    .select('content')
    .eq('id', 'about')
    .maybeSingle();

  if (error) {
    throw error;
  }

  return (data?.content as SiteContent | undefined) ?? null;
};

export const saveSiteContent = async (patch: SiteContent): Promise<void> => {
  const { error } = await getSupabaseClient().rpc('merge_site_content', {
    p_patch: patch,
  });

  if (error) {
    throw error;
  }
};

export const watchSiteContent = (
  onChange: (content: SiteContent | null) => void,
  onError: (error: Error) => void,
): (() => void) => {
  const client = getSupabaseClient();
  const channel = client
    .channel('site-content-about')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'site_content', filter: 'id=eq.about' },
      () => {
        void getSiteContent().then(onChange).catch(onError);
      },
    )
    .subscribe((status, error) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onError(error ?? new Error(`Site content subscription failed: ${status}`));
      }
    });

  return () => {
    void client.removeChannel(channel).catch(onError);
  };
};
