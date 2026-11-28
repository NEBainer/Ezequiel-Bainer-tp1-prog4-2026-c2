-- El cliente solo puede cancelar (modificar) una compra propia que siga activa, con la entrada
-- sin usar y el candy sin entregar.
-- Antes la política pedía solo que la compra fuera propia: si el perfil tenía datos viejos
-- (la pantalla abierta desde antes de que el empleado validara el QR), la base aceptaba
-- cancelar una compra ya usada y devolvía el crédito. Ahora la regla está en la base.
-- candy_validado es null cuando la compra no tiene candy: por eso "is not true".

drop policy "compras: cancelar las propias" on public.compras;

create policy "compras: cancelar las propias" on public.compras for update to authenticated
  using (
    usuario_id = auth.uid()
    and estado = 'activa'
    and entrada_validada is not true
    and candy_validado is not true
  )
  with check (usuario_id = auth.uid());
