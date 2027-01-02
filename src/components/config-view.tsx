"use client";

import { AuditLog } from "./audit-log";
import { AlertSettings } from "./alert-settings";
import { AppearanceSettings } from "./appearance-settings";
import { BankManager } from "./banks";
import { useBusiness } from "./business-context";
import { BusinessSettings } from "./business-settings";
import { CategoryManager } from "./categories";
import { IntegrationSettings } from "./integration-settings";
import { ProfitSettings } from "./profit-settings";
import { SessionSettings } from "./session-settings";
import { MobileHelp } from "./support";
import { Alert, cx } from "./ui";

export function ConfigView() {
  const { canManage } = useBusiness();
  return (
    <div className={cx("grid grid-cols-[minmax(0,1fr)] gap-4", canManage && "lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]")}>
      {canManage && (
        <div className="flex min-w-0 flex-col gap-4">
          <AlertSettings />
          <BankManager />
          <CategoryManager kind="expense" />
          <AuditLog />
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-4">
        {/* Es de este dispositivo: la ve cualquier usuario. */}
        <AppearanceSettings />
        {canManage ? (
          <>
            <ProfitSettings />
            <BusinessSettings />
            <IntegrationSettings />
          </>
        ) : (
          <Alert>Solo el dueño o un administrador puede cambiar los datos del negocio.</Alert>
        )}
        {/* Es de la cuenta de cada quien: la ve cualquier usuario. */}
        <SessionSettings />
        <MobileHelp />
      </div>
    </div>
  );
}
