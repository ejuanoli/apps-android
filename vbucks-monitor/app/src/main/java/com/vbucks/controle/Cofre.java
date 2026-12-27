package com.vbucks.controle;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Senhas das contas, criptografadas com uma chave do Android Keystore (AES-GCM) que nunca sai do aparelho.
 * Ficam num arquivo próprio (cofre.xml), fora do backup do Android e fora do backup em texto do app.
 */
public class Cofre {
    static final String ALIAS = "vbucks_cofre";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("cofre", Context.MODE_PRIVATE); }

    static SecretKey chave() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(ALIAS, null)).getSecretKey();
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return kg.generateKey();
    }

    static String chaveConta(String id) { return "s_" + id.replaceAll("[^A-Za-z0-9_.-]", ""); }

    static boolean salvar(Context c, String id, String senha) {
        try {
            if (senha == null || senha.isEmpty()) { prefs(c).edit().remove(chaveConta(id)).apply(); return true; }
            Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
            ci.init(Cipher.ENCRYPT_MODE, chave());
            byte[] iv = ci.getIV(), ct = ci.doFinal(senha.getBytes(StandardCharsets.UTF_8));
            byte[] tudo = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, tudo, 0, iv.length);
            System.arraycopy(ct, 0, tudo, iv.length, ct.length);
            prefs(c).edit().putString(chaveConta(id), Base64.encodeToString(tudo, Base64.NO_WRAP)).apply();
            return true;
        } catch (Exception e) { return false; }
    }

    static String ler(Context c, String id) {
        try {
            String s = prefs(c).getString(chaveConta(id), "");
            if (s.isEmpty()) return "";
            byte[] tudo = Base64.decode(s, Base64.NO_WRAP);
            Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
            ci.init(Cipher.DECRYPT_MODE, chave(), new GCMParameterSpec(128, tudo, 0, 12));
            return new String(ci.doFinal(tudo, 12, tudo.length - 12), StandardCharsets.UTF_8);
        } catch (Exception e) { return ""; }
    }

    static boolean tem(Context c, String id) { return !prefs(c).getString(chaveConta(id), "").isEmpty(); }
}
