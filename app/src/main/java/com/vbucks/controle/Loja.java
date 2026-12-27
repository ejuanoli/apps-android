package com.vbucks.controle;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Loja diária via Fortnite-API (mesma fonte do FortniteShop), reduzida aos campos usados na tela. */
public class Loja {
    static final String URL_SHOP = "https://fortnite-api.com/v2/shop?language=pt-BR";
    static final String[] CHAVES = {"brItems", "tracks", "instruments", "cars", "legoKits"};

    static String imagem(JSONObject e, JSONObject item) {
        JSONArray rs = e.optJSONObject("newDisplayAsset") != null ? e.optJSONObject("newDisplayAsset").optJSONArray("renderImages") : null;
        if (rs != null && rs.length() > 0 && rs.optJSONObject(0) != null && !rs.optJSONObject(0).optString("image").isEmpty())
            return rs.optJSONObject(0).optString("image");
        JSONObject b = e.optJSONObject("bundle");
        if (b != null && !b.optString("image").isEmpty()) return b.optString("image");
        if (item == null) return "";
        if (!item.optString("albumArt").isEmpty()) return item.optString("albumArt");
        JSONObject im = item.optJSONObject("images");
        if (im != null) for (String k : new String[]{"featured", "icon", "large", "small", "smallIcon"})
            if (!im.optString(k).isEmpty() && !"null".equals(im.optString(k))) return im.optString(k);
        return "";
    }

    static void add(JSONArray a, String u) {
        if (u == null || u.isEmpty() || "null".equals(u) || !u.startsWith("http")) return;
        u = u.replace("http://", "https://");
        for (int i = 0; i < a.length(); i++) if (u.equals(a.optString(i))) return;
        a.put(u);
    }

    /** Todas as imagens possíveis da oferta, da melhor para a pior (o app tenta a próxima se uma falhar). */
    static JSONArray imagens(JSONObject e, JSONObject item) {
        JSONArray a = new JSONArray();
        JSONObject nda = e.optJSONObject("newDisplayAsset");
        JSONArray rs = nda != null ? nda.optJSONArray("renderImages") : null;
        for (int i = 0; rs != null && i < rs.length(); i++) add(a, rs.optJSONObject(i) != null ? rs.optJSONObject(i).optString("image") : null);
        if (nda != null) add(a, nda.optString("materialInstances"));
        JSONObject b = e.optJSONObject("bundle");
        if (b != null) add(a, b.optString("image"));
        for (String k : CHAVES) {
            JSONArray arr = e.optJSONArray(k);
            for (int j = 0; arr != null && j < arr.length(); j++) {
                JSONObject it = arr.optJSONObject(j);
                if (it == null) continue;
                add(a, it.optString("albumArt"));
                JSONObject im = it.optJSONObject("images");
                if (im != null) for (String f : new String[]{"featured", "icon", "large", "smallIcon", "small"}) add(a, im.optString(f));
                if (a.length() >= 6) return a;
            }
        }
        return a;
    }

    static void atualizar(Context c) {
        try {
            HttpURLConnection con = (HttpURLConnection) new URL(URL_SHOP).openConnection();
            con.setConnectTimeout(10000);
            con.setReadTimeout(20000);
            con.setRequestProperty("User-Agent", "ControleVBucks/1.0");
            String key = Alarms.prefs(c).getString("apikey", "");
            if (!key.isEmpty()) con.setRequestProperty("Authorization", key);
            int code = con.getResponseCode();
            if (code != 200) throw new Exception("Fortnite-API respondeu HTTP " + code + (code == 401 || code == 403 ? " (informe uma API key)" : ""));
            InputStream in = con.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[32768];
            int n, total = 0;
            while ((n = in.read(buf)) > 0 && total < 25000000) { out.write(buf, 0, n); total += n; }
            in.close();
            JSONObject data = new JSONObject(out.toString("UTF-8")).optJSONObject("data");
            if (data == null) throw new Exception("Resposta inesperada da API.");
            JSONArray lista = new JSONArray();
            JSONArray es = data.optJSONArray("entries");
            for (int i = 0; es != null && i < es.length(); i++) {
                JSONObject e = es.getJSONObject(i);
                JSONObject item = null, comRaridade = null;
                String chaveItem = "";
                for (String k : CHAVES) {
                    JSONArray arr = e.optJSONArray(k);
                    for (int j = 0; arr != null && j < arr.length(); j++) {
                        JSONObject it = arr.getJSONObject(j);
                        if (item == null) { item = it; chaveItem = k; }
                        if (comRaridade == null && it.optJSONObject("rarity") != null) comRaridade = it;
                    }
                }
                JSONObject b = e.optJSONObject("bundle"), lay = e.optJSONObject("layout"), cores = e.optJSONObject("colors"), ban = e.optJSONObject("banner");
                String nome = b != null && !b.optString("name").isEmpty() ? b.optString("name")
                        : item != null && !item.optString("name").isEmpty() ? item.optString("name")
                        : item != null && !item.optString("title").isEmpty() ? item.optString("title") : e.optString("devName");
                String tipo = b != null && !b.optString("info").isEmpty() ? b.optString("info")
                        : item != null && item.optJSONObject("type") != null ? item.optJSONObject("type").optString("displayValue") : "";
                JSONObject o = new JSONObject();
                o.put("id", e.optString("offerId"));
                o.put("nome", nome);
                o.put("tipo", tipo);
                // categoria usada na ordenação lógica da loja
                String tv = item != null && item.optJSONObject("type") != null ? item.optJSONObject("type").optString("value") : "";
                String cat;
                if (b != null && !b.optString("name").isEmpty()) cat = "pacote";
                else if ("tracks".equals(chaveItem)) cat = "musica";
                else if ("instruments".equals(chaveItem)) cat = "instrumento";
                else if ("cars".equals(chaveItem)) cat = "carro";
                else if ("legoKits".equals(chaveItem)) cat = "lego";
                else if ("outfit".equals(tv)) cat = "skin";
                else if ("pickaxe".equals(tv)) cat = "picareta";
                else if ("backpack".equals(tv)) cat = "mochila";
                else if ("glider".equals(tv)) cat = "planador";
                else if ("shoe".equals(tv)) cat = "tenis";
                else if ("emote".equals(tv)) cat = "gesto";
                else if ("wrap".equals(tv)) cat = "envelopamento";
                else if ("contrail".equals(tv)) cat = "rastro";
                else if ("spray".equals(tv)) cat = "spray";
                else if ("loadingscreen".equals(tv)) cat = "tela";
                else if ("toy".equals(tv)) cat = "brinquedo";
                else if ("pet".equals(tv) || "petcarrier".equals(tv)) cat = "mascote";
                else cat = "outro";
                o.put("cat", cat);
                String conj = item != null && item.optJSONObject("set") != null ? item.optJSONObject("set").optString("value") : "";
                o.put("conj", conj.toLowerCase(java.util.Locale.ROOT));
                o.put("raridade", comRaridade != null ? comRaridade.getJSONObject("rarity").optString("displayValue") : "");
                JSONArray imgs = imagens(e, item);
                o.put("imagem", imgs.length() > 0 ? imgs.getString(0) : "");
                o.put("imgs", imgs);
                JSONArray inc = new JSONArray();
                for (String k : CHAVES) {
                    JSONArray arr = e.optJSONArray(k);
                    for (int j = 0; arr != null && j < arr.length() && inc.length() < 12; j++) {
                        JSONObject it = arr.optJSONObject(j);
                        if (it == null) continue;
                        JSONObject im = it.optJSONObject("images");
                        String img = !it.optString("albumArt").isEmpty() ? it.optString("albumArt")
                                : im != null ? (!im.optString("icon").isEmpty() ? im.optString("icon") : im.optString("smallIcon")) : "";
                        JSONObject x = new JSONObject();
                        x.put("id", it.optString("id").toLowerCase(java.util.Locale.ROOT));
                        x.put("nome", !it.optString("name").isEmpty() ? it.optString("name") : it.optString("title"));
                        x.put("img", "null".equals(img) ? "" : img.replace("http://", "https://"));
                        inc.put(x);
                    }
                }
                o.put("inc", inc);
                // ids de todos os cosméticos da oferta (base do controle "Tenho / Não tenho")
                JSONArray idsArr = new JSONArray();
                for (String k : CHAVES) {
                    JSONArray arr = e.optJSONArray(k);
                    for (int j2 = 0; arr != null && j2 < arr.length(); j2++) {
                        JSONObject it = arr.optJSONObject(j2);
                        if (it != null && !it.optString("id").isEmpty()) idsArr.put(it.optString("id").toLowerCase(java.util.Locale.ROOT));
                    }
                }
                o.put("ids", idsArr);
                o.put("preco", e.optInt("finalPrice"));
                o.put("regular", e.optInt("regularPrice"));
                o.put("banner", ban != null ? ban.optString("value") : "");
                o.put("secao", lay != null ? lay.optString("name", "Outros") : "Outros");
                o.put("indice", lay != null ? lay.optInt("index", 999) : 999);
                o.put("saida", e.optString("outDate", ""));
                o.put("cor1", cores != null ? cores.optString("color1") : "");
                o.put("cor3", cores != null ? cores.optString("color3") : "");
                lista.put(o);
            }
            JSONObject res = new JSONObject();
            res.put("data", data.optString("date", ""));
            res.put("vbIcon", data.optString("vbuckIcon", ""));
            res.put("hora", System.currentTimeMillis());
            res.put("itens", lista);
            Alarms.prefs(c).edit().putString("loja", res.toString()).putString("lojaErro", "").apply();
        } catch (Exception e) {
            Alarms.prefs(c).edit().putString("lojaErro", String.valueOf(e.getMessage())).apply();
        }
    }
}
