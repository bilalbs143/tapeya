import { useMemo, useState } from 'react';

import { getApiErrorMessage } from '@/shared/api/errors';
import {
  BaseDialog,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/dialogs/BaseDialog';
import { FILE_RULES, pickFiles, toFormData, useObjectUrl } from '@/shared/files';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Form } from '@/shared/ui/Form';
import { Input } from '@/shared/ui/Input';
import { SelectField, SelectItem } from '@/shared/ui/Select';
import { toast } from '@/shared/ui/toast';

import {
  useCreateVendorCategoryMutation,
  useGetVendorCategoriesQuery,
  useUpdateVendorCategoryMutation,
} from '../api/vendorShopApi';
import type { ShopCategory } from '../model/schemas';

const NONE = '__none__';

type SellerCategoryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: ShopCategory | null | undefined;
  canEdit?: boolean | undefined;
};

/** Add / edit category sheet — name, optional parent, optional image. */

export function SellerCategoryDialog({
  open,
  onOpenChange,
  category = null,
  canEdit = true,
}: SellerCategoryDialogProps) {
  return (
    <BaseDialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <CategoryDialogBody
          key={category?.id ?? 'new'}
          category={category}
          canEdit={canEdit}
          onOpenChange={onOpenChange}
        />
      ) : null}
    </BaseDialog>
  );
}

function CategoryDialogBody({
  category,
  canEdit,
  onOpenChange,
}: {
  category: ShopCategory | null;
  canEdit: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const isEdit = Boolean(category?.id);
  const { data: allCategories = [] } = useGetVendorCategoriesQuery({ all: true });
  const [createCategory, createState] = useCreateVendorCategoryMutation();
  const [updateCategory, updateState] = useUpdateVendorCategoryMutation();
  const busy = createState.isLoading || updateState.isLoading;

  const [name, setName] = useState(category?.name ?? '');
  const [parentId, setParentId] = useState(category?.parentId != null ? String(category.parentId) : NONE);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [clearedExisting, setClearedExisting] = useState(false);

  const parentOptions = useMemo(
    () => allCategories.filter((c) => !isEdit || c.id !== category?.id),
    [allCategories, category?.id, isEdit]
  );

  const existingImage = !clearedExisting && !imageFile ? (category?.imageUrl ?? null) : null;
  const imagePreview = useObjectUrl(imageFile);

  async function onImagePick() {
    const { files, problem } = await pickFiles(FILE_RULES.shopImage);
    const file = files[0];
    if (problem) setImageError(problem.message);
    if (!file) return;
    setImageError(null);
    setClearedExisting(true);
    setImageFile(file);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || busy) return;
    if (!name.trim()) {
      setNameError('Name is required.');
      return;
    }
    setNameError(null);

    const parent = parentId === NONE || parentId === '' ? null : Number(parentId);

    try {
      const fields = { name: name.trim(), parent_id: Number.isFinite(parent) ? parent : null };
      const body = imageFile
        ? toFormData({ name: fields.name, parent_id: fields.parent_id ?? '', image: imageFile })
        : fields;

      if (isEdit && category) {
        await updateCategory({ id: category.id, body }).unwrap();
        toast({ title: 'Category Updated', tone: 'success' });
      } else {
        await createCategory(body).unwrap();
        toast({ title: 'Category Created', tone: 'success' });
      }
      onOpenChange(false);
    } catch (err) {
      toast({
        title: getApiErrorMessage(err, isEdit ? 'Could not update category.' : 'Could not create category.'),
        tone: 'error',
      });
    }
  }

  const preview = imagePreview ?? existingImage;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isEdit ? 'Edit Category' : 'Add Category'}</DialogTitle>
        <DialogDescription>What buyers filter by</DialogDescription>
      </DialogHeader>

      <DialogBody>
        <Form id="seller-category-form" density="compact" onSubmit={(ev) => void onSubmit(ev)}>
          <Input
            label="Name"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
            error={nameError ?? undefined}
            disabled={!canEdit}
            placeholder="Bats"
          />

          <SelectField
            label="Parent Category"
            value={parentId}
            onValueChange={setParentId}
            disabled={!canEdit}
            triggerClassName="h-12 rounded-field text-body-sm font-semibold"
          >
            <SelectItem value={NONE}>None</SelectItem>
            {parentOptions.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectField>

          <Field
            label="Image"
            error={imageError ?? undefined}
            hint={imageError ? undefined : 'JPG, PNG or WebP, max 2 MB.'}
          >
            {({ id }) => (
              <div className="flex items-center gap-3">
                <span className="bg-surface-raised border-border-subtle flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-panel border">
                  {preview ? (
                    <img src={preview} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-dim font-mono text-4xs font-bold">IMG</span>
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {canEdit ? (
                    <>
                      <button
                        type="button"
                        id={id}
                        onClick={() => void onImagePick()}
                        className="text-brand-text self-start text-2xs font-bold"
                      >
                        {preview ? 'Replace Image' : 'Upload Image'}
                      </button>
                      {preview ? (
                        <button
                          type="button"
                          onClick={() => {
                            setImageFile(null);
                            setClearedExisting(true);
                            setImageError(null);
                          }}
                          className="text-dim self-start text-2xs font-semibold"
                        >
                          Remove
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-dim text-2xs">On file.</span>
                  )}
                </div>
              </div>
            )}
          </Field>
        </Form>
      </DialogBody>

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary" size="md" disabled={busy}>
            Cancel
          </Button>
        </DialogClose>
        {canEdit ? (
          <Button type="submit" form="seller-category-form" size="md" loading={busy}>
            {isEdit ? 'Save Category' : 'Add Category'}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
}
