package br.ultimazona.game;

import android.annotation.TargetApi;
import android.os.Build;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.WebView;

/**
 * Captura do mouse (Android 8+): o ponteiro some e o app recebe o movimento relativo, os botões e a roda.
 * Tudo é repassado ao jogo (window.__zm, __zb, __zw), que gira a câmera e atira.
 */
@TargetApi(Build.VERSION_CODES.O)
final class MouseCapture implements View.OnCapturedPointerListener {
    private final WebView web;
    private int lastButtons = 0;
    private float accX = 0f, accY = 0f;
    private boolean pending = false;
    private float padX = 0f, padY = 0f;
    private boolean padActive = false;

    private final Runnable flush = new Runnable() {
        @Override
        public void run() {
            pending = false;
            float x = accX, y = accY;
            accX = 0f;
            accY = 0f;
            if (x != 0f || y != 0f) js("window.__zm&&__zm(" + x + "," + y + ")");
        }
    };

    MouseCapture(WebView web) {
        this.web = web;
    }

    void setOn(boolean on) {
        if (on) {
            web.setOnCapturedPointerListener(this);
            web.requestFocus();
            web.requestPointerCapture();
        } else {
            web.releasePointerCapture();
            lastButtons = 0;
            padActive = false;
            accX = 0f;
            accY = 0f;
        }
    }

    private void js(String code) {
        web.evaluateJavascript(code, null);
    }

    @Override
    public boolean onCapturedPointer(View v, MotionEvent e) {
        int action = e.getActionMasked();
        if (action == MotionEvent.ACTION_SCROLL) {
            float s = e.getAxisValue(MotionEvent.AXIS_VSCROLL);
            if (s != 0f) js("window.__zw&&__zw(" + s + ")");
            return true;
        }
        int bs = e.getButtonState();
        if (bs != lastButtons) {
            lastButtons = bs;
            js("window.__zb&&__zb(" + bs + ")");
        }
        if (e.isFromSource(InputDevice.SOURCE_TOUCHPAD)) {
            // touchpad: as posições vêm absolutas, então usamos a diferença entre uma amostra e outra
            if (action == MotionEvent.ACTION_DOWN) {
                padX = e.getX();
                padY = e.getY();
                padActive = true;
            } else if (action == MotionEvent.ACTION_MOVE && padActive) {
                accX += e.getX() - padX;
                accY += e.getY() - padY;
                padX = e.getX();
                padY = e.getY();
            } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                padActive = false;
            }
        } else if (action == MotionEvent.ACTION_MOVE || action == MotionEvent.ACTION_HOVER_MOVE) {
            // mouse: getX()/getY() já são o deslocamento relativo (somamos também as amostras agrupadas)
            for (int h = 0; h < e.getHistorySize(); h++) {
                accX += e.getHistoricalX(h);
                accY += e.getHistoricalY(h);
            }
            accX += e.getX();
            accY += e.getY();
        }
        if (!pending && (accX != 0f || accY != 0f)) {
            pending = true;
            web.postOnAnimation(flush);
        }
        return true;
    }
}
