package com.vbucks.controle;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Atualização pelo GitHub Releases: o app consulta a última release do repositório, baixa o APK e abre o instalador do Android.
 * O Android só instala se o APK tiver a mesma assinatura do app instalado, então um arquivo de outra origem é recusado.
 */
public class Atualizador {
    static final String REPO = "ejuanoli/apps-android";
    // O repositório reúne mais de um app: as releases do V-Bucks têm tag "v1.2.0" e as dos outros apps têm prefixo ("ponto-v1.0.0").
    static final String API = "https://api.github.com/repos/" + REPO + "/releases?per_page=30";
    static final String PREFIXO_DOWNLOAD = "https://github.com/" + REPO + "/releases/download/";

    private static JSONObject estado = novo("inicio", "");
    private static boolean ocupado = false;
    private static String urlApk = "";

    static JSONObject novo(String fase, String msg) {
        JSONObject o = new JSONObject();
        try { o.put("fase", fase); o.put("msg", msg); } catch (Exception e) { }
        return o;
    }

    static synchronized void set(String fase, String msg) {
        try { estado.put("fase", fase); estado.put("msg", msg); } catch (Exception e) { }
    }

    static synchronized void put(String k, Object v) {
        try { estado.put(k, v); } catch (Exception e) { }
    }

    static synchronized String estadoJson() { return estado.toString(); }

    static PackageInfo pacote(Context c) throws Exception {
        return c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
    }

    static String versaoAtual(Context c) {
        try { return pacote(c).versionName; } catch (Exception e) { return "0"; }
    }

    /** Compara "1.2.10" com "1.2.9" número a número (ignora o "v" inicial e sufixos como -beta). */
    static int comparar(String a, String b) {
        String[] x = limpa(a).split("\\."), y = limpa(b).split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? num(x[i]) : 0, q = i < y.length ? num(y[i]) : 0;
            if (p != q) return p < q ? -1 : 1;
        }
        return 0;
    }

    static String limpa(String v) { return v == null ? "0" : v.trim().replaceFirst("^[vV]", "").replaceFirst("[-+].*$", ""); }

    static int num(String s) {
        try { return Integer.parseInt(s.replaceAll("[^0-9]", "")); } catch (Exception e) { return 0; }
    }

    static File arquivo(Context c) {
        File d = new File(c.getCacheDir(), "updates");
        d.mkdirs();
        return new File(d, "atualizacao.apk");
    }

    /** Consulta a última release. Só roda quando o usuário toca em verificar (ou uma vez ao abrir, no máximo a cada 12 h). */
    static void verificar(final Context c) {
        synchronized (Atualizador.class) {
            if (ocupado) return;
            ocupado = true;
            estado = novo("verificando", "Procurando atualização...");
            put("atual", versaoAtual(c));
        }
        new Thread(() -> {
            try {
                HttpURLConnection con = (HttpURLConnection) new URL(API).openConnection();
                con.setConnectTimeout(12000);
                con.setReadTimeout(20000);
                con.setRequestProperty("Accept", "application/vnd.github+json");
                con.setRequestProperty("User-Agent", "VBucksMonitor/" + versaoAtual(c));
                int code = con.getResponseCode();
                if (code == 404) { set("atualizado", "Ainda não há versões publicadas."); return; }
                if (code == 403 || code == 429) { set("erro", "O GitHub limitou as consultas. Tente de novo em alguns minutos."); return; }
                if (code != 200) { set("erro", "O GitHub respondeu com erro " + code + "."); return; }
                InputStream in = con.getInputStream();
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[8192];
                int n, total = 0;
                while ((n = in.read(b)) > 0 && total < 2000000) { out.write(b, 0, n); total += n; }
                in.close();
                JSONArray lista = new JSONArray(out.toString("UTF-8"));
                // a mais nova (maior versão) entre as releases deste app: tag só com número, com ou sem "v"
                JSONObject r = new JSONObject();
                String tag = "";
                for (int k = 0; k < lista.length(); k++) {
                    JSONObject x = lista.optJSONObject(k);
                    if (x == null || x.optBoolean("draft") || x.optBoolean("prerelease")) continue;
                    String t = x.optString("tag_name", "");
                    if (!t.matches("^[vV]?\\d+(\\.\\d+)*$")) continue;
                    if (tag.isEmpty() || comparar(t, tag) > 0) { tag = t; r = x; }
                }
                String atual = versaoAtual(c);
                Alarms.prefs(c).edit().putLong("updVerificadoEm", System.currentTimeMillis()).apply();
                put("nova", limpa(tag));
                put("notas", r.optString("body", ""));
                put("nome", r.optString("name", ""));
                put("data", r.optString("published_at", ""));
                if (tag.isEmpty() || comparar(tag, atual) <= 0) { set("atualizado", "Você está na versão mais recente."); return; }
                String url = "";
                long tam = 0;
                JSONArray as = r.optJSONArray("assets");
                for (int i = 0; as != null && i < as.length(); i++) {
                    JSONObject a = as.getJSONObject(i);
                    String nome = a.optString("name", "").toLowerCase();
                    String u = a.optString("browser_download_url", "");
                    if (nome.endsWith(".apk") && u.startsWith(PREFIXO_DOWNLOAD)) { url = u; tam = a.optLong("size", 0); break; }
                }
                if (url.isEmpty()) { set("erro", "A versão " + limpa(tag) + " foi publicada, mas sem o arquivo APK."); return; }
                urlApk = url;
                put("tam", tam);
                set("disponivel", "Versão " + limpa(tag) + " disponível.");
            } catch (Exception e) {
                set("erro", "Sem conexão com o GitHub: " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
            } finally {
                synchronized (Atualizador.class) { ocupado = false; }
            }
        }).start();
    }

    static boolean verificarSeNecessario(Context c) {
        long ult = Alarms.prefs(c).getLong("updVerificadoEm", 0);
        if (System.currentTimeMillis() - ult < 12L * 3600000L) return false;
        verificar(c);
        return true;
    }

    /** Baixa o APK da release para o cache do app, com progresso. */
    static void baixar(final Context c) {
        synchronized (Atualizador.class) {
            if (ocupado || urlApk.isEmpty()) return;
            ocupado = true;
            set("baixando", "Baixando a atualização...");
            put("baixado", 0);
        }
        new Thread(() -> {
            File dest = arquivo(c);
            try {
                if (!urlApk.startsWith(PREFIXO_DOWNLOAD)) { set("erro", "Endereço de download inesperado."); return; }
                HttpURLConnection con = (HttpURLConnection) new URL(urlApk).openConnection();
                con.setConnectTimeout(15000);
                con.setReadTimeout(30000);
                con.setRequestProperty("User-Agent", "VBucksMonitor/" + versaoAtual(c));
                if (con.getResponseCode() != 200) { set("erro", "O download falhou (erro " + con.getResponseCode() + ")."); return; }
                long tam = con.getContentLengthLong();
                if (tam > 0) put("tam", tam);
                InputStream in = con.getInputStream();
                FileOutputStream fo = new FileOutputStream(dest);
                byte[] b = new byte[32768];
                int n;
                long lido = 0, ultimo = 0;
                while ((n = in.read(b)) > 0) {
                    fo.write(b, 0, n);
                    lido += n;
                    if (lido - ultimo > 65536) { ultimo = lido; put("baixado", lido); }
                    if (lido > 120L * 1024 * 1024) throw new Exception("Arquivo grande demais.");
                }
                fo.close();
                in.close();
                put("baixado", lido);
                // confere se é mesmo este app e se é mais novo
                PackageInfo pi = c.getPackageManager().getPackageArchiveInfo(dest.getAbsolutePath(), 0);
                PackageInfo atual = pacote(c);
                if (pi == null) { dest.delete(); set("erro", "O arquivo baixado não é um APK válido."); return; }
                if (!c.getPackageName().equals(pi.packageName)) { dest.delete(); set("erro", "O arquivo baixado não é deste aplicativo."); return; }
                if (pi.versionName != null && comparar(pi.versionName, atual.versionName) <= 0) { dest.delete(); set("erro", "O arquivo baixado não é mais novo que a versão instalada."); return; }
                set("pronto", "Atualização baixada. Toque em instalar.");
            } catch (Exception e) {
                dest.delete();
                set("erro", "Falha no download: " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
            } finally {
                synchronized (Atualizador.class) { ocupado = false; }
            }
        }).start();
    }

    /** Abre o instalador do Android. Na primeira vez o Android pede para permitir instalar deste app. */
    static void instalar(Activity act) {
        File f = arquivo(act);
        if (!f.exists()) { set("erro", "O arquivo da atualização não está mais no aparelho. Baixe de novo."); return; }
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
            set("permissao", "Permita que o V-Bucks Monitor instale atualizações e volte para o app.");
            act.runOnUiThread(() -> {
                try { act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName()))); } catch (Exception e) { }
            });
            return;
        }
        act.runOnUiThread(() -> {
            try {
                Uri u = ApkProvider.URI;
                Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                act.startActivity(i);
                set("instalando", "Confirme a instalação na tela do Android.");
            } catch (Exception e) {
                set("erro", "Não consegui abrir o instalador: " + e.getMessage());
            }
        });
    }
}
