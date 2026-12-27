package com.vbucks.controle;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(final Context c, Intent i) {
        Alarms.agendar(c); // deixa o próximo disparo agendado antes de qualquer coisa
        if (!Alarms.ativo(c)) return;
        final long agora = System.currentTimeMillis();
        final int m = Alarms.minutoDoDiaUtc(agora);
        final String hoje = Alarms.diaUtc(agora);
        final SharedPreferences p = Alarms.prefs(c);
        final PendingResult pr = goAsync();
        new Thread(() -> {
            try {
                if (m <= Alarms.ULTIMA_TENTATIVA_MIN + 3) {
                    // 21:00 BRT em diante: procura os V-Bucks do dia (uma vez por dia)
                    boolean ultima = m >= Alarms.ULTIMA_TENTATIVA_MIN;
                    if (!hoje.equals(p.getString("alertaDia", ""))) {
                        int r = Alarms.verificar(c, false);
                        if (r == 0) {
                            p.edit().putString("alertaDia", hoje).apply();
                        } else if (ultima) {
                            Alarms.aviso(c, "Salve o Mundo · sem confirmação",
                                    "Não consegui confirmar os V-Bucks de hoje (a rotação não apareceu na fonte em 11 minutos).");
                            p.edit().putString("alertaDia", hoje).apply();
                        }
                    }
                    // Loja nova (também vira às 21:00): avisa se algum item da lista de desejos entrou
                    if (Alarms.avisoLoja(c) && Alarms.temDesejos(c) && !hoje.equals(p.getString("lojaDia", ""))) {
                        boolean feito = false;
                        try { feito = Alarms.checarLoja(c, false); } catch (Exception e) { }
                        if (feito || ultima) p.edit().putString("lojaDia", hoje).apply();
                    }
                    Alarms.agendar(c); // pula as tentativas restantes se já concluiu
                } else {
                    // Lembretes de login: cada vez mais insistentes, só enquanto houver conta pendente
                    int idx = Alarms.indiceLembrete(m);
                    if (idx < 0 || !Alarms.lembretes(c)) return;
                    if (Alarms.pendentesHoje(c) == 0) return; // todas logaram: sem lembrete
                    Alarms.notificarLembrete(c, idx);
                }
            } finally {
                pr.finish();
            }
        }).start();
    }
}
