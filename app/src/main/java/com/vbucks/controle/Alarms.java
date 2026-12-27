package com.vbucks.controle;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import java.util.TimeZone;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Alertas de V-Bucks do Salve o Mundo.
 * A rotação diária vira 00:00 UTC = 21:00 BRT. Às 21:00 o app consulta a fonte e, se a rotação do
 * dia ainda não apareceu, tenta de novo a cada minuto até 21:11. Depois disso, lembretes de login no
 * estilo Duolingo: avisos cada vez mais insistentes até o dia virar, que param quando todas as contas logaram. Cada rotação encontrada fica guardada no aparelho (aba Missões).
 */
public class Alarms {
    static final String CANAL = "alertas_vbucks";
    static final String URL_FONTE = "https://vbucksdaily.com/";
    static final String AGENTE = "AlertasVBucksApp/1.0 (uso pessoal; leitura diária da página inicial)";
    static final int ULTIMA_TENTATIVA_MIN = 11;      // minutos após 00:00 UTC
    // Lembretes de login (minutos do dia em UTC): 21:30, 22:30, 08:00, 12:00, 17:00, 19:30 e 20:30 BRT
    static final int[] LEMBRETE_MIN = {30, 90, 660, 900, 1200, 1350, 1410};
    static String ultimaRotacao = "";

    static final String[][] MISSOES_PT = {
        {"evacuate the shelter", "Evacuar o Abrigo"},
        {"evacuate the survivors", "Evacuar os Sobreviventes"},
        {"retrieve the data", "Recuperar os Dados"},
        {"ride the lightning", "Cavalgar o Raio"},
        {"deliver the bomb", "Entregar a Bomba"},
        {"build the radar grid", "Construir a Grade de Radar"},
        {"destroy the encampments", "Destruir os Acampamentos"},
        {"fight the storm", "Enfrentar a Tempestade"},
        {"fight category 4 storm", "Enfrentar a Tempestade Categoria 4"},
        {"category 4 fight the storm", "Enfrentar a Tempestade Categoria 4"},
        {"repair the shelter", "Consertar o Abrigo"},
    };

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("notif", Context.MODE_PRIVATE);
    }

    static boolean ativo(Context c) {
        return prefs(c).getBoolean("ativo", true);
    }

    static String diaUtc(long t) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(t));
    }

    static int minutoDoDiaUtc(long t) {
        return (int) ((t % 86400000L) / 60000L);
    }

    static boolean lembretes(Context c) {
        return prefs(c).getBoolean("lembretes", true);
    }

    /** Índice (0..6) do lembrete cujo horário acabou de chegar, ou -1. */
    static int indiceLembrete(int minutoUtc) {
        for (int i = 0; i < LEMBRETE_MIN.length; i++)
            if (minutoUtc >= LEMBRETE_MIN[i] && minutoUtc < LEMBRETE_MIN[i] + 10) return i;
        return -1;
    }

    /** Quantas contas ainda estão sem login hoje (-1 = o app não informou hoje). */
    static int pendentesHoje(Context c) {
        try {
            JSONObject r = new JSONObject(prefs(c).getString("resumo", "{}"));
            if (diaUtc(System.currentTimeMillis()).equals(r.optString("dia"))) return r.optInt("pend", -1);
        } catch (Exception e) { }
        return -1;
    }

    /** Título e texto do lembrete, cada vez mais insistentes, citando as contas pendentes e a sequência em risco. */
    static String[] mensagemLembrete(Context c, int idx) {
        int seq = 0;
        String quem = "suas contas";
        try {
            JSONObject r = new JSONObject(prefs(c).getString("resumo", "{}"));
            if (diaUtc(System.currentTimeMillis()).equals(r.optString("dia")) && r.optInt("pend", 0) > 0) {
                seq = r.optInt("seq", 0);
                JSONArray ns = r.optJSONArray("nomes");
                if (ns != null && ns.length() > 0) {
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < ns.length() && i < 2; i++) { if (i > 0) sb.append(", "); sb.append(ns.getString(i)); }
                    if (ns.length() > 2) sb.append(" e mais ").append(ns.length() - 2);
                    quem = sb.toString();
                }
            }
        } catch (Exception e) { }
        String dias = seq + (seq == 1 ? " dia" : " dias");
        switch (idx) {
            case 0: return new String[]{"Hora do login",
                    "Pendentes: " + quem + ". " + (seq > 0 ? "Sua sequência de " + dias + " depende de você." : "Leva menos de um minuto.")};
            case 1: return new String[]{"Já fez o login?",
                    "Pendentes: " + quem + ". Cada login rende 100 V-Bucks."};
            case 2: return new String[]{"Bom dia! Login pendente",
                    "Pendentes: " + quem + ". Garanta os 100 V-Bucks de hoje."};
            case 3: return new String[]{"Não deixe para depois",
                    seq > 0 ? "Sua sequência de " + dias + " está em jogo. Pendentes: " + quem + "." : "Pendentes: " + quem + ". Ainda dá tempo."};
            case 4: return new String[]{"Sua sequência está em risco",
                    seq > 0 ? "Restam poucas horas e ainda faltam logins: " + quem + ". São " + dias + " de sequência." : "Restam poucas horas. Pendentes: " + quem + "."};
            case 5: return new String[]{"Últimas horas do dia",
                    "Pendentes: " + quem + ". " + (seq > 0 ? "Você perde " + dias + " de sequência se não entrar." : "A rotação vira às 21:00.")};
            default: return new String[]{"Última chance de hoje",
                    "Menos de 30 minutos! Pendentes: " + quem + "."};
        }
    }

    /** Próximo disparo (ms). Pula as tentativas de V-Bucks de um dia cujo alerta já foi enviado. */
    static long proxima(Context c, long agora) {
        String feitoDia = prefs(c).getString("alertaDia", "");
        String lojaDia = prefs(c).getString("lojaDia", "");
        boolean querLoja = avisoLoja(c) && temDesejos(c);
        boolean lem = lembretes(c);
        long meia = agora - (agora % 86400000L);
        for (int dia = 0; dia <= 2; dia++) {
            for (int m = 0; m < 1440; m++) {
                boolean tentativa = m <= ULTIMA_TENTATIVA_MIN;
                boolean lembrete = false;
                for (int l : LEMBRETE_MIN) if (m == l) lembrete = true;
                if (!tentativa && !(lembrete && lem)) continue;
                long t = meia + dia * 86400000L + m * 60000L;
                if (t <= agora + 1000) continue;
                if (tentativa && diaUtc(t).equals(feitoDia) && (!querLoja || diaUtc(t).equals(lojaDia))) continue;
                return t;
            }
        }
        return agora + 3600000L;
    }

    static PendingIntent pi(Context c) {
        Intent i = new Intent(c, AlarmReceiver.class);
        return PendingIntent.getBroadcast(c, 21, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void agendar(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        am.cancel(pi(c));
        if (!ativo(c)) return;
        long t = proxima(c, System.currentTimeMillis());
        boolean exato = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exato) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi(c));
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi(c));
    }

    // ---------------------------------------------------------------- V-Bucks

    static JSONObject lerFonte() throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(URL_FONTE).openConnection();
        con.setConnectTimeout(6000);
        con.setReadTimeout(6000);
        con.setRequestProperty("User-Agent", AGENTE);
        con.setRequestProperty("Accept", "text/html");
        InputStream in = con.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n, total = 0;
        while ((n = in.read(buf)) > 0 && total < 3000000) { out.write(buf, 0, n); total += n; }
        in.close();
        String html = out.toString("UTF-8");
        Matcher m = Pattern.compile("<script type=\"application/json\" id=\"mission-bootstrap\">(.*?)</script>",
                Pattern.DOTALL).matcher(html);
        if (!m.find()) throw new Exception("Formato inesperado: mission-bootstrap não encontrado.");
        JSONObject snap = new JSONObject(m.group(1)).optJSONObject("snapshot");
        return snap == null ? new JSONObject() : snap;
    }

    static String traduz(String tipo) {
        for (String[] p : MISSOES_PT) if (p[0].equalsIgnoreCase(tipo)) return p[1];
        return tipo;
    }

    /** Lê a fonte; se a rotação de hoje já saiu, guarda e devolve o registro do dia (senão null). */
    static JSONObject consultar(Context c) throws Exception {
        long agora = System.currentTimeMillis();
        String hoje = diaUtc(agora);
        JSONObject snap = lerFonte();
        ultimaRotacao = snap.optString("rotationId", "");
        if (!hoje.equals(ultimaRotacao)) return null;
        int total = 0;
        JSONArray lista = new JSONArray();
        JSONArray ms = snap.optJSONArray("missions");
        for (int i = 0; ms != null && i < ms.length(); i++) {
            JSONObject m = ms.getJSONObject(i);
            int q = m.optInt("quantity", 0);
            boolean vb = "vbucks".equals(m.optString("category")) || m.optString("reward").toLowerCase().contains("v-bucks");
            if (q <= 0 || !vb) continue;
            total += q;
            JSONObject o = new JSONObject();
            o.put("tipo", traduz(m.optString("type", "Missão")));
            o.put("zona", m.optString("zone"));
            o.put("poder", m.optString("pl"));
            o.put("quantidade", q);
            o.put("biome", m.optString("biome", ""));
            lista.put(o);
        }
        JSONObject rec = new JSONObject();
        rec.put("data", hoje);
        rec.put("tipo", total > 0 ? "vbucks" : "sem_vbucks");
        rec.put("quantidade", total);
        rec.put("missoes", lista);
        rec.put("hora", agora);
        guardar(c, rec);
        return rec;
    }

    static void guardar(Context c, JSONObject rec) {
        try {
            JSONObject dias = new JSONObject(prefs(c).getString("dias", "{}"));
            dias.put(rec.getString("data"), rec);
            TreeSet<String> ks = new TreeSet<>();
            for (Iterator<String> it = dias.keys(); it.hasNext(); ) ks.add(it.next());
            while (ks.size() > 40) { dias.remove(ks.first()); ks.remove(ks.first()); }
            prefs(c).edit().putString("dias", dias.toString()).apply();
        } catch (Exception e) { }
    }

    /** @return 0 = rotação de hoje encontrada e alerta emitido; 1 = rotação ainda não saiu; 2 = erro de rede/formato. */
    static int verificar(Context c, boolean manual) {
        try {
            JSONObject rec = consultar(c);
            if (rec == null) {
                if (manual) aviso(c, "Verificação manual", "A rotação de hoje ainda não apareceu na fonte (última: " + ultimaRotacao + ").");
                return 1;
            }
            if (rec.getInt("quantidade") > 0) notificarMissoes(c, rec);
            else notificarSemVbucks(c);
            return 0;
        } catch (Exception e) {
            if (manual) aviso(c, "Verificação manual", "Falha ao consultar a fonte: " + e.getMessage());
            return 2;
        }
    }

    static void aviso(Context c, String titulo, String texto) {
        notificar(c, titulo, texto);
        registrar(c, titulo + " — " + texto.replace("\n", " "));
    }

    // ---------------------------------------------------------------- notificações

    static String agoraBrt() {
        SimpleDateFormat f = new SimpleDateFormat("dd/MM HH:mm", new Locale("pt", "BR"));
        f.setTimeZone(TimeZone.getTimeZone("America/Sao_Paulo"));
        return f.format(new Date());
    }

    static void registrar(Context c, String texto) {
        try {
            JSONArray velho = new JSONArray(prefs(c).getString("hist", "[]"));
            JSONArray novo = new JSONArray();
            novo.put(agoraBrt() + " — " + texto);
            for (int i = 0; i < velho.length() && i < 29; i++) novo.put(velho.get(i));
            prefs(c).edit().putString("hist", novo.toString()).apply();
        } catch (Exception e) { }
    }

    // Canais separados: cada tipo de aviso pode ser ajustado à parte nas configurações do Android.
    static final String C_MIS = "missoes", C_LEM = "lembretes", C_LOJA = "loja", C_CONTA = "conta";
    // Ids fixos: um lembrete novo substitui o anterior em vez de empilhar.
    static final int ID_MIS = 1001, ID_LEM = 2001, ID_LOJA = 3001, ID_CONTA = 4001;
    static final int COR = 0xFF3DA0FF;

    static NotificationManager nm(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    static void canais(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = nm(c);
        if (nm.getNotificationChannel(CANAL) != null) nm.deleteNotificationChannel(CANAL); // canal único das versões antigas
        String[][] cs = {
            {C_MIS, "Missões de V-Bucks", "Aviso diário às 21:00 com os V-Bucks do Salve o Mundo", "4"},
            {C_LEM, "Lembretes de login", "Avisos cada vez mais insistentes enquanto houver conta sem login", "4"},
            {C_LOJA, "Lista de desejos na loja", "Avisa quando um item que você quer entra na loja", "3"},
            {C_CONTA, "Conta Epic", "Andamento da atualização pelo Raika", "3"},
        };
        for (String[] x : cs) {
            NotificationChannel ch = new NotificationChannel(x[0], x[1], Integer.parseInt(x[3]));
            ch.setDescription(x[2]);
            ch.enableLights(true);
            ch.setLightColor(COR);
            nm.createNotificationChannel(ch);
        }
    }

    /** Abre o app já na tela certa (login, missões, loja, perfil ou marcar_todas). */
    static PendingIntent abrirApp(Context c, String destino) {
        Intent i = new Intent(c, MainActivity.class).putExtra("destino", destino == null ? "" : destino)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, ("abrir_" + destino).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static Notification.Action acao(Context c, String rotulo, String destino) {
        return new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(c, R.drawable.ic_notif), rotulo, abrirApp(c, destino)).build();
    }

    @SuppressWarnings("deprecation")
    static Notification.Builder base(Context c, String canal, String titulo, String texto, String destino) {
        canais(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, canal) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_notif).setColor(COR).setContentTitle(titulo).setContentText(texto.split("\n")[0])
                .setStyle(new Notification.BigTextStyle().bigText(texto)).setContentIntent(abrirApp(c, destino))
                .setAutoCancel(true).setShowWhen(true);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        return b;
    }

    static long ateViradaUtc() {
        long agora = System.currentTimeMillis();
        return 86400000L - (agora % 86400000L);
    }

    /** Aviso genérico (teste, verificação manual). */
    static void notificar(Context c, String titulo, String texto) {
        nm(c).notify((int) (System.currentTimeMillis() % 100000), base(c, C_MIS, titulo, texto, "").build());
    }

    static void notificarConta(Context c, String titulo, String texto) {
        nm(c).notify(ID_CONTA, base(c, C_CONTA, titulo, texto, "perfil").build());
    }

    /** Missões do dia: uma linha por missão e atalhos para ver as missões ou abrir o login. */
    static void notificarMissoes(Context c, JSONObject rec) throws Exception {
        int total = rec.getInt("quantidade");
        JSONArray ms = rec.getJSONArray("missoes");
        String titulo = total + " V-Bucks hoje no Salve o Mundo";
        Notification.InboxStyle st = new Notification.InboxStyle().setBigContentTitle(titulo);
        StringBuilder hist = new StringBuilder();
        for (int i = 0; i < ms.length(); i++) {
            JSONObject m = ms.getJSONObject(i);
            String linha = m.getInt("quantidade") + " V-Bucks · " + m.getString("tipo") + " · " + m.optString("zona") + " (poder " + m.optString("poder") + ")";
            st.addLine(linha);
            if (hist.length() > 0) hist.append(" | ");
            hist.append(linha);
        }
        st.setSummaryText("Faça o login nas contas e as missões");
        String resumo = ms.length() == 1 ? "1 missão com V-Bucks" : ms.length() + " missões com V-Bucks";
        Notification.Builder b = base(c, C_MIS, titulo, resumo + ". Toque para ver.", "missoes")
                .setStyle(st).setSubText("Salve o Mundo").setCategory(Notification.CATEGORY_EVENT)
                .addAction(acao(c, "Ver missões", "missoes")).addAction(acao(c, "Abrir login", "login"));
        nm(c).notify(ID_MIS, b.build());
        registrar(c, titulo + " — " + hist);
    }

    static void notificarSemVbucks(Context c) {
        String t = "Salve o Mundo · sem V-Bucks hoje";
        String x = "Nenhuma missão com V-Bucks na rotação de hoje. O login diário ainda rende 100 V-Bucks por conta.";
        nm(c).notify(ID_MIS, base(c, C_MIS, t, x, "login").addAction(acao(c, "Abrir login", "login")).build());
        registrar(c, t + " — " + x);
    }

    /** Lembrete de login: substitui o anterior, mostra o progresso das contas e some sozinho quando o dia vira. */
    static void notificarLembrete(Context c, int idx) {
        String[] msg = mensagemLembrete(c, idx);
        Notification.Builder b = base(c, C_LEM, msg[0], msg[1], "login").setCategory(Notification.CATEGORY_REMINDER)
                .addAction(acao(c, "Abrir login", "login")).addAction(acao(c, "Já entrei em todas", "marcar_todas"));
        try {
            JSONObject r = new JSONObject(prefs(c).getString("resumo", "{}"));
            int tot = r.optInt("total", 0), pend = r.optInt("pend", 0);
            if (tot > 0 && diaUtc(System.currentTimeMillis()).equals(r.optString("dia"))) {
                b.setProgress(tot, tot - pend, false);
                int seq = r.optInt("seq", 0);
                b.setSubText((tot - pend) + " de " + tot + " contas" + (seq > 0 ? " · sequência de " + seq + (seq == 1 ? " dia" : " dias") : ""));
            }
        } catch (Exception e) { }
        if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(ateViradaUtc());
        nm(c).notify(ID_LEM, b.build());
        registrar(c, msg[0] + " — " + msg[1]);
    }

    static void cancelarLembrete(Context c) { nm(c).cancel(ID_LEM); }

    // ---------------------------------------------------------------- lista de desejos na loja

    static boolean avisoLoja(Context c) { return prefs(c).getBoolean("avisoLoja", true); }

    static boolean temDesejos(Context c) {
        try {
            JSONObject d = new JSONObject(prefs(c).getString("desejos", "{}"));
            return (d.optJSONArray("ids") != null && d.optJSONArray("ids").length() > 0)
                    || (d.optJSONArray("metas") != null && d.optJSONArray("metas").length() > 0);
        } catch (Exception e) { return false; }
    }

    /**
     * Baixa a loja e avisa se algum item da lista de desejos (ou objetivo de alguma conta) está à venda.
     * @return true quando a loja de hoje já foi avaliada.
     */
    static boolean checarLoja(Context c, boolean manual) throws Exception {
        Loja.atualizar(c);
        String s = prefs(c).getString("loja", "");
        if (s.isEmpty()) {
            if (manual) aviso(c, "Lista de desejos", "Não consegui carregar a loja agora.");
            return false;
        }
        JSONObject L = new JSONObject(s);
        boolean deHoje = L.optString("data", "").startsWith(diaUtc(System.currentTimeMillis()));
        if (!deHoje && !manual) return false;
        JSONObject d = new JSONObject(prefs(c).getString("desejos", "{}"));
        java.util.HashSet<String> ids = new java.util.HashSet<>(), metas = new java.util.HashSet<>();
        JSONArray a = d.optJSONArray("ids");
        for (int i = 0; a != null && i < a.length(); i++) ids.add(a.optString(i).toLowerCase(Locale.ROOT));
        a = d.optJSONArray("metas");
        for (int i = 0; a != null && i < a.length(); i++) metas.add(a.optString(i).toLowerCase(Locale.ROOT));
        java.util.ArrayList<String> achados = new java.util.ArrayList<>();
        String primeiro = "";
        JSONArray itens = L.optJSONArray("itens");
        for (int i = 0; itens != null && i < itens.length(); i++) {
            JSONObject it = itens.getJSONObject(i);
            boolean bate = metas.contains(it.optString("nome").toLowerCase(Locale.ROOT));
            JSONArray its = it.optJSONArray("ids");
            for (int j = 0; !bate && its != null && j < its.length(); j++) if (ids.contains(its.optString(j))) bate = true;
            if (!bate) continue;
            if (primeiro.isEmpty()) primeiro = it.optString("nome");
            String linha = it.optString("nome") + " · " + String.format(new Locale("pt", "BR"), "%,d", it.optInt("preco")) + " V-Bucks";
            if (!achados.contains(linha)) achados.add(linha);
        }
        if (achados.isEmpty()) {
            if (manual) aviso(c, "Lista de desejos", "Nenhum item da sua lista está na loja hoje.");
            return true;
        }
        String titulo = achados.size() == 1 ? primeiro + " está na loja hoje" : achados.size() + " itens da sua lista na loja hoje";
        Notification.InboxStyle st = new Notification.InboxStyle().setBigContentTitle(titulo);
        for (String x : achados) st.addLine(x);
        st.setSummaryText("Toque para ver na loja");
        Notification.Builder b = base(c, C_LOJA, titulo, achados.get(0) + (achados.size() > 1 ? " e mais " + (achados.size() - 1) : ""), "loja")
                .setStyle(st).setSubText("Loja do dia").setCategory(Notification.CATEGORY_RECOMMENDATION)
                .addAction(acao(c, "Ver na loja", "loja"));
        if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(ateViradaUtc());
        nm(c).notify(ID_LOJA, b.build());
        registrar(c, titulo + " — " + android.text.TextUtils.join(" | ", achados));
        return true;
    }
}
