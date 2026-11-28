import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Auth } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase';
import { ListaEsperaService } from '../../services/lista-espera.service';
import { MiEspera, turnoVigente, venceTurno } from '../../interfaces/ListaEspera';
import { ComprasService, HORAS_LIMITE_CANCELACION, sePuedeCancelar } from '../../services/compras.service';
import { Compra } from '../../interfaces/Compra';
import { EntradaTicket } from '../../components/entrada-ticket/entrada-ticket';
import { NotificacionesService } from '../../services/notificaciones.service';

@Component({
  selector: 'app-perfil',
  imports: [CurrencyPipe, DatePipe, RouterLink, EntradaTicket],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css',
})
export class Perfil implements OnInit {
  authS = inject(Auth);
  private comprasS = inject(ComprasService);
  private supabaseS = inject(SupabaseService);
  private listaEsperaS = inject(ListaEsperaService);
  private notificacionesS = inject(NotificacionesService);

  esperas = signal<MiEspera[]>([]);
  turnoVigente = turnoVigente;
  venceTurno = venceTurno;

  compras = signal<Compra[]>([]);
  puntos = signal(0);
  credito = signal(0);
  canjes = signal<{ descripcion: string; puntos: number; created_at: string }[]>([]);
  cargando = signal(true);
  mensaje = signal<string | null>(null);
  aCancelar = signal<string | null>(null); // id de la compra que pide confirmación
  horasLimite = HORAS_LIMITE_CANCELACION;

  proximas = computed(() =>
    this.compras().filter(
      (c) => c.estado === 'activa' && new Date(c.funciones!.inicio).getTime() > Date.now(),
    ),
  );

  historial = computed(() => this.compras().filter((c) => !this.proximas().includes(c)));

  // Compras de funciones que suspendió el cine y que todavía no pasaron: se ofrece reubicarse (R-49)
  canceladasPorElCine = computed(() =>
    this.compras().filter(
      (c) => c.estado === 'cancelada' && c.funciones?.cancelada && new Date(c.funciones.inicio).getTime() > Date.now(),
    ),
  );

  enviandoPrueba = signal(false);

  // Botón de prueba: dispara una push al momento a este mismo usuario
  async probarPush() {
    const usuario = this.authS.usuarioActual();
    if (!usuario) {
      return;
    }
    this.enviandoPrueba.set(true);
    const { error, enviadas } = await this.notificacionesS.enviarPrueba(usuario.id);
    this.enviandoPrueba.set(false);
    this.mensaje.set(error ?? (enviadas > 0 ? 'Notificación de prueba enviada.' : 'No hay suscripciones activas para enviar.'));
  }

  async ngOnInit() {
    await this.cargar();
  }

  async cargar() {
    // Al recargar la página el signal usuarioActual puede no estar cargado todavía
    const { data } = await this.supabaseS.Auth.getSession();
    const usuario = data.session?.user;
    if (!usuario) {
      return;
    }
    if (!this.authS.perfil()) {
      await this.authS.cargarPerfil(usuario.id);
    }
    const [compras, saldos, esperas] = await Promise.all([
      this.comprasS.traerDeUsuario(usuario.id),
      this.comprasS.traerSaldos(usuario.id),
      this.listaEsperaS.traerMias(usuario.id),
    ]);
    this.compras.set(compras);
    this.esperas.set(esperas);
    this.puntos.set(saldos.puntos);
    this.credito.set(saldos.credito);
    this.canjes.set(saldos.canjes);
    this.cargando.set(false);
  }

  sePuedeCancelar(compra: Compra) {
    return sePuedeCancelar(compra);
  }

  async cancelar(compra: Compra) {
    // Se vuelve a chequear el horario al confirmar (pudo pasar tiempo con la pantalla abierta)
    if (!sePuedeCancelar(compra)) {
      this.mensaje.set(`Solo se puede cancelar hasta ${HORAS_LIMITE_CANCELACION} horas antes de la función.`);
      return;
    }
    // Si los puntos que dio esta compra ya se canjearon en otra, cancelarla dejaría el saldo negativo
    if ((await this.comprasS.puntosAlCancelar(compra)) < 0) {
      this.aCancelar.set(null);
      this.mensaje.set(
        'No podés cancelar esta compra: ya usaste los puntos que te dio. Cancelá primero la compra donde los canjeaste.',
      );
      return;
    }
    const { error, usada } = await this.comprasS.cancelar(compra);
    this.aCancelar.set(null);
    if (error) {
      this.mensaje.set('No se pudo cancelar la compra.');
      return;
    }
    // La base la rechazó: la entrada o el candy se usaron mientras esta pantalla estaba abierta
    if (usada) {
      this.mensaje.set('Esta compra ya fue usada en el cine y no se puede cancelar.');
      await this.cargar();
      return;
    }
    const credito = Number(compra.pagado_tarjeta) + Number(compra.pagado_credito);
    this.mensaje.set(`Compra cancelada. Se acreditaron $ ${credito.toLocaleString('es-AR')} en tu cuenta.`);
    // Se liberaron butacas: si la función tenía lista de espera, el primero recibe el aviso ya
    // (sin esperar al cron). No se espera la respuesta para no demorar la pantalla.
    this.listaEsperaS.procesar();
    await this.cargar();
  }

  async salirDeEspera(id: number) {
    await this.listaEsperaS.salirse(id);
    this.esperas.update((lista) => lista.filter((e) => e.id !== id));
  }
}
