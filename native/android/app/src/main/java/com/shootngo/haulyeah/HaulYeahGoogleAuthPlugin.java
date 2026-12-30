package com.shootngo.haulyeah;

import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.UserRecoverableAuthException;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Task;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Google authorization for Drive. GIS web OAuth is blocked in WebViews.
 * Drive sign-in still needs an Android OAuth client (package + SHA-1) in Google Cloud.
 */
@CapacitorPlugin(name = "HaulYeahGoogleAuth")
public class HaulYeahGoogleAuthPlugin extends Plugin {
    private static final String DEFAULT_SCOPES =
        "https://www.googleapis.com/auth/drive.file "
            + "https://www.googleapis.com/auth/drive "
            + "https://www.googleapis.com/auth/userinfo.email";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private GoogleSignInClient signInClient;

    @Override
    public void load() {
        GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestEmail()
            .requestScopes(
                new Scope("https://www.googleapis.com/auth/drive.file"),
                new Scope("https://www.googleapis.com/auth/drive"),
                new Scope("https://www.googleapis.com/auth/userinfo.email")
            )
            .build();
        signInClient = GoogleSignIn.getClient(getContext(), gso);
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        boolean forcePicker = Boolean.TRUE.equals(call.getBoolean("forcePicker", false));
        GoogleSignInAccount last = GoogleSignIn.getLastSignedInAccount(getContext());
        if (!forcePicker && last != null && last.getAccount() != null) {
            fetchToken(call, last, call.getString("scopes", DEFAULT_SCOPES));
            return;
        }
        Intent intent = signInClient.getSignInIntent();
        startActivityForResult(call, intent, "signInResult");
    }

    @ActivityCallback
    private void signInResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(result.getData());
        try {
            GoogleSignInAccount account = task.getResult(ApiException.class);
            fetchToken(call, account, call.getString("scopes", DEFAULT_SCOPES));
        } catch (ApiException e) {
            call.reject("Google sign-in failed (" + e.getStatusCode() + ")", e);
        }
    }

    @PluginMethod
    public void revoke(PluginCall call) {
        final String token = call.getString("token", "");
        executor.execute(() -> {
            try {
                if (token != null && !token.isEmpty()) {
                    GoogleAuthUtil.clearToken(getContext(), token);
                }
            } catch (Exception ignored) {
            }
            signInClient.signOut().addOnCompleteListener(task -> call.resolve());
        });
    }

    private void fetchToken(PluginCall call, GoogleSignInAccount account, String scopes) {
        executor.execute(() -> {
            try {
                String scopeArg = "oauth2:" + (scopes == null || scopes.trim().isEmpty() ? DEFAULT_SCOPES : scopes.trim());
                String token = GoogleAuthUtil.getToken(getContext(), account.getAccount(), scopeArg);
                JSObject ret = new JSObject();
                ret.put("accessToken", token);
                ret.put("expiresIn", 3600);
                ret.put("email", account.getEmail() == null ? "" : account.getEmail());
                call.resolve(ret);
            } catch (UserRecoverableAuthException e) {
                Intent recover = e.getIntent();
                if (recover != null) {
                    startActivityForResult(call, recover, "recoverResult");
                } else {
                    call.reject("Google needs another sign-in tap", e);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Could not get a Google access token" : e.getMessage(), e);
            }
        });
    }

    @ActivityCallback
    private void recoverResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        GoogleSignInAccount last = GoogleSignIn.getLastSignedInAccount(getContext());
        if (last == null) {
            call.reject("Google sign-in was cancelled");
            return;
        }
        fetchToken(call, last, call.getString("scopes", DEFAULT_SCOPES));
    }
}
