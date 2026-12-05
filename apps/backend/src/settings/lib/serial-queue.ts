/**
 * Semáforo de 1: las tareas se ejecutan una detrás de otra, en orden de llegada. Una tarea que
 * falla no bloquea a las siguientes.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
